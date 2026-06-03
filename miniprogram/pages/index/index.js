const app = getApp();
const db = wx.cloud.database();
const POSTER_WIDTH = 750;
const POSTER_HEIGHT = 1200;
const POSTER_MAX_PIXEL_RATIO = 1.5;
const POSTER_EXPORT_SCALE = 1.5;
const SCREENSHOT_FRAME = {
  x: 66,
  y: 228,
  width: 618,
  height: 552,
};
const SCREENSHOT_MAX_WIDTH = 1600;
const SCREENSHOT_MAX_HEIGHT = 5200;
const SCREENSHOT_PREVIEW_SCALE = 1.5;
const DEFAULT_POSTER_BG = "#102a43";

Page({
  data: {
    loading: true,
    submitting: false,
    userInfo: null,
    openid: "",
    welcomeName: "跑者",
    screenshotPath: "",
    distance: "",
    elevation: "0",
    isGroupTraining: false,
    scorePreview: 0,
    currentMonthDistance: 0,
    templates: [],
    selectedTemplateId: "",
    selectedTemplateUrl: "",
    selectedTemplateFileID: "",
    hasManualTemplateSelection: false,
    posterTempUrl: "",
    pendingRecordId: "",
    showPosterModal: false,
  },

  onLoad() {
    this.fetchPosterTemplates();

    if (this.restoreLocalUser()) {
      return;
    }

    this.silentLogin();
  },

  async onShow() {
    if (app.globalData.userInfo) {
      this.setData({
        loading: false,
        userInfo: app.globalData.userInfo,
        welcomeName: app.globalData.userInfo.nickname || "跑者",
      });
    }

    await this.refreshMonthDistanceAndTemplates();
  },

  restoreLocalUser() {
    const localUserInfo = app.globalData.userInfo || wx.getStorageSync("userInfo");

    if (!localUserInfo || !localUserInfo.nickname) {
      return false;
    }

    app.globalData.userInfo = localUserInfo;
    this.setData({
      loading: false,
      userInfo: localUserInfo,
      openid: app.globalData.openid || localUserInfo._openid || "",
      welcomeName: localUserInfo.nickname || "跑者",
    });
    this.refreshMonthDistanceAndTemplates();
    return true;
  },

  async silentLogin() {
    wx.showLoading({
      title: "登录中",
      mask: true,
    });

    try {
      if (this.restoreLocalUser()) {
        return;
      }

      const openid = await this.getOpenid({ silent: true });
      if (!openid) {
        const cachedUserInfo = wx.getStorageSync("userInfo");

        if (cachedUserInfo) {
          app.globalData.userInfo = cachedUserInfo;
          this.setData({
            loading: false,
            userInfo: cachedUserInfo,
            welcomeName: cachedUserInfo.nickname || "跑者",
          });
          return;
        }

        await this.redirectToRegister();
        return;
      }

      const userRes = await db
        .collection("users")
        .where({
          _openid: openid,
        })
        .limit(1)
        .get();

      const userInfo = userRes.data[0];
      if (userInfo) {
        app.globalData.userInfo = userInfo;
        wx.setStorageSync("userInfo", userInfo);
        this.setData({
          loading: false,
          openid,
          userInfo,
          welcomeName: userInfo.nickname || "跑者",
        });
        await this.refreshMonthDistanceAndTemplates();
        return;
      }

      if (this.restoreLocalUser()) {
        return;
      }

      await this.redirectToRegister();
    } catch (err) {
      console.error("silent login failed", err);
      if (!this.restoreLocalUser()) {
        await this.redirectToRegister();
      }
      this.setData({
        loading: false,
      });
    } finally {
      wx.hideLoading();
    }
  },

  redirectToRegister() {
    return new Promise((resolve) => {
      wx.redirectTo({
        url: "/pages/register/register",
        complete: resolve,
      });
    });
  },

  async getOpenid(options = {}) {
    if (this.data.openid) {
      return this.data.openid;
    }

    if (app.globalData.openid) {
      this.setData({
        openid: app.globalData.openid,
      });
      return app.globalData.openid;
    }

    try {
      const loginRes = await wx.cloud.callFunction({
        name: "login",
      });
      const openid = loginRes.result && loginRes.result.openid;

      if (!openid) {
        throw new Error("openid is empty");
      }

      app.globalData.openid = openid;
      this.setData({
        openid,
      });
      return openid;
    } catch (err) {
      console.warn("login cloud function unavailable", err);
      if (options.silent) {
        return "";
      }
      throw err;
    }
  },

  async chooseScreenshot() {
    try {
      const res = await wx.chooseMedia({
        count: 1,
        mediaType: ["image"],
        sourceType: ["album", "camera"],
        sizeType: ["compressed"],
      });
      const file = res.tempFiles && res.tempFiles[0];

      if (file && file.tempFilePath) {
        wx.showLoading({
          title: "处理图片",
          mask: true,
        });
        const screenshotPath = await this.prepareUploadedScreenshot(file.tempFilePath);
        wx.hideLoading();

        this.setData({
          screenshotPath,
        });
      }
    } catch (err) {
      wx.hideLoading();
      if (err.errMsg && err.errMsg.indexOf("cancel") > -1) {
        return;
      }
      console.error("choose media failed", err);
      wx.showToast({
        title: "截图选择失败",
        icon: "none",
      });
    }
  },

  onDistanceInput(e) {
    const distance = e.detail.value;
    this.setData({
      distance,
      scorePreview: this.calculateScore(distance, this.data.elevation, this.data.isGroupTraining),
    });
  },

  onElevationInput(e) {
    const elevation = e.detail.value;
    this.setData({
      elevation,
      scorePreview: this.calculateScore(this.data.distance, elevation, this.data.isGroupTraining),
    });
  },

  onGroupTrainingChange(e) {
    const isGroupTraining = !!e.detail.value;

    this.setData({
      isGroupTraining,
      scorePreview: this.calculateScore(this.data.distance, this.data.elevation, isGroupTraining),
    });
  },

  calculateScore(distanceValue, elevationValue, isGroupTraining = false) {
    const distance = Number(distanceValue);
    const elevation = Number(elevationValue);
    let distanceScore = 0;

    if (distance >= 42) {
      distanceScore = 12;
    } else if (distance >= 21) {
      distanceScore = 8;
    } else if (distance >= 15) {
      distanceScore = 5;
    } else if (distance >= 10) {
      distanceScore = 3;
    } else if (distance >= 5) {
      distanceScore = 2;
    } else if (distance >= 2) {
      distanceScore = 1;
    }

    const elevationScore = Number.isFinite(elevation)
      ? Math.floor(elevation / 500) * 3
      : 0;

    return distanceScore + elevationScore + (isGroupTraining ? 2 : 0);
  },

  validateForm() {
    const distance = Number(this.data.distance);
    const elevation = this.normalizeElevation();
    const currentUser = app.globalData.userInfo || this.data.userInfo;

    if (!currentUser) {
      return "请先完成跑团注册";
    }

    if (!this.data.screenshotPath) {
      return "请上传今日运动截图";
    }

    if (this.data.distance === "" || !Number.isFinite(distance) || distance <= 0) {
      return "请填写有效里程";
    }

    if (!Number.isFinite(elevation) || elevation < 0) {
      return "请填写有效累计爬升";
    }

    return "";
  },

  normalizeElevation() {
    if (this.data.elevation === "") {
      return 0;
    }

    return Number(this.data.elevation);
  },

  getSubmitErrorMessage(err) {
    const code = err && err.errCode;
    const message = (err && (err.errMsg || err.message)) || "";
    const lowerMessage = message.toLowerCase();

    if (lowerMessage.indexOf("collection not exists") > -1 || lowerMessage.indexOf("collection not exist") > -1) {
      return "请先创建 checkin_records 集合";
    }

    if (lowerMessage.indexOf("functionname") > -1 || lowerMessage.indexOf("function not found") > -1) {
      return "请先部署 submitCheckin 云函数";
    }

    if (
      lowerMessage.indexOf("permission") > -1 ||
      lowerMessage.indexOf("auth") > -1 ||
      lowerMessage.indexOf("access denied") > -1 ||
      lowerMessage.indexOf("not allowed") > -1 ||
      code === -502003 ||
      code === -502005
    ) {
      return "数据库权限不足，请检查集合权限";
    }

    if (lowerMessage.indexOf("network") > -1 || lowerMessage.indexOf("timeout") > -1) {
      return "网络异常，提交失败";
    }

    return message ? `提交失败：${message}` : "提交失败，请重试";
  },

  getPosterErrorMessage(err) {
    const message = (err && (err.errMsg || err.message)) || "";

    if (message.indexOf("auth deny") > -1 || message.indexOf("auth denied") > -1) {
      return "相册权限未开启，海报暂未保存";
    }

    if (message.indexOf("cancel") > -1) {
      return "已取消保存海报";
    }

    if (message.indexOf("download") > -1 || message.indexOf("load") > -1) {
      return "海报图片加载失败，请检查模板图权限";
    }

    return "海报保存失败，请重试";
  },

  getConfirmErrorMessage(err) {
    const message = (err && (err.errMsg || err.message)) || "";

    if (message.indexOf("function") > -1) {
      return "请先部署 confirmCheckin 云函数";
    }

    return message ? `积分生效失败：${message}` : "积分生效失败，请重试";
  },

  async fetchPosterTemplates() {
    try {
      const res = await db
        .collection("app_settings")
        .where({
          key: "poster_theme",
        })
        .limit(1)
        .get();
      const setting = res.data && res.data[0];
      const rawTemplates = Array.isArray(setting && setting.templates)
        ? setting.templates
        : [];
      const templates = await this.normalizeTemplates(rawTemplates);

      this.setData({
        templates,
        selectedTemplateId: "",
        selectedTemplateUrl: "",
        selectedTemplateFileID: "",
      });
      await this.refreshMonthDistanceAndTemplates();
    } catch (err) {
      console.warn("poster templates unavailable", err);
      this.setData({
        templates: [],
        selectedTemplateId: "",
        selectedTemplateUrl: "",
        selectedTemplateFileID: "",
      });
    }
  },

  async normalizeTemplates(rawTemplates) {
    const templates = rawTemplates
      .filter((item) => item && item.id !== undefined && item.name && item.url)
      .map((item) => {
        const rawUrl = String(item.url || "").trim();

        return {
        id: String(item.id),
        name: item.name,
          fileID: this.isCloudFileID(rawUrl) ? rawUrl : "",
          url: rawUrl,
          thumbUrl: "",
        unlockThreshold: Number(item.unlockThreshold || 0),
        };
      });

    return Promise.all(
      templates.map(async (template) => ({
        ...template,
        thumbUrl: await this.resolveTemplateImageUrl(template.url),
      }))
    );
  },

  async resolveTemplateImageUrl(url) {
    if (!url) {
      return "";
    }

    if (this.isCloudFileID(url)) {
      const downloadedPath = await this.downloadCloudFile(url);

      if (downloadedPath) {
        return downloadedPath;
      }

      const tempUrl = await this.getCloudTempFileURL(url);
      return tempUrl || "";
    }

    if (url.indexOf("http") === 0) {
      return await this.prepareCanvasImageSrc(url);
    }

    return url;
  },

  getCloudTempFileURL(fileID) {
    return wx.cloud
      .getTempFileURL({
        fileList: [fileID],
      })
      .then((res) => {
        const file = res.fileList && res.fileList[0];

        return file && file.status === 0 ? file.tempFileURL : "";
      })
      .catch((err) => {
        console.warn("cloud temp url unavailable", err);
        return "";
      });
  },

  downloadCloudFile(fileID) {
    return new Promise((resolve) => {
      wx.cloud.downloadFile({
        fileID,
        success: (res) => resolve(res.tempFilePath || ""),
        fail: (err) => {
          console.warn("cloud file download failed", err);
          resolve("");
        },
      });
    });
  },

  isCloudFileID(url) {
    return typeof url === "string" && url.indexOf("cloud://") === 0;
  },

  selectTemplate(e) {
    const id = String(e.currentTarget.dataset.id || "");
    const template = this.data.templates.find((item) => item.id === id);

    if (template && template.locked) {
      wx.showToast({
        title: `当月跑量未达标，还差 ${template.remaining} km，继续加油！`,
        icon: "none",
      });
      return;
    }

      this.setData({
        templates: this.markSelectedTemplate(this.data.templates, id),
        selectedTemplateId: id,
        selectedTemplateUrl: template ? template.thumbUrl || template.url : "",
        selectedTemplateFileID: template ? template.fileID : "",
        hasManualTemplateSelection: true,
      });
  },

  markSelectedTemplate(templates, selectedId) {
    const id = String(selectedId || "");

    return templates.map((item) => ({
      ...item,
      selected: item.id === id && !item.locked,
    }));
  },

  async refreshMonthDistanceAndTemplates() {
    const openid = this.data.openid || app.globalData.openid || (app.globalData.userInfo && app.globalData.userInfo._openid);

    if (!openid) {
      this.applyTemplateUnlockState(this.data.currentMonthDistance || 0);
      return;
    }

    try {
      const currentMonthDistance = await this.getCurrentMonthDistance(openid);

      this.setData({
        currentMonthDistance,
      });
      this.applyTemplateUnlockState(currentMonthDistance);
    } catch (err) {
      console.warn("current month distance unavailable", err);
      this.applyTemplateUnlockState(this.data.currentMonthDistance || 0);
    }
  },

  async getCurrentMonthDistance(openid) {
    const { start, end } = this.getCurrentMonthRange();
    const command = db.command;
    const pageSize = 100;
    let skip = 0;
    let total = 0;

    while (true) {
      const res = await db
        .collection("checkin_records")
        .where({
          _openid: openid,
          status: "valid",
          createTime: command.gte(start).and(command.lt(end)),
        })
        .field({
          distance: true,
        })
        .skip(skip)
        .limit(pageSize)
        .get();
      const records = res.data || [];

      records.forEach((record) => {
        const distance = Number(record.distance || 0);
        if (Number.isFinite(distance)) {
          total += distance;
        }
      });

      if (records.length < pageSize) {
        break;
      }

      skip += pageSize;
    }

    return Number(total.toFixed(2));
  },

  getCurrentMonthRange() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    return { start, end };
  },

  applyTemplateUnlockState(currentMonthDistance, options = {}) {
    const templates = this.data.templates.map((item) => {
      const threshold = Number(item.unlockThreshold || 0);
      const locked = threshold > currentMonthDistance;
      const remaining = locked
        ? Number((threshold - currentMonthDistance).toFixed(1)).toString()
        : "0";

      return {
        ...item,
        unlockThreshold: threshold,
        unlockThresholdText: Number(threshold.toFixed(1)).toString(),
        locked,
        remaining,
      };
    });
    const currentSelected = templates.find((item) => item.id === this.data.selectedTemplateId && !item.locked);
    const shouldPreferHighest = options.preferHighest || !this.data.hasManualTemplateSelection;
    const nextSelected = shouldPreferHighest
      ? this.getHighestUnlockedTemplate(templates)
      : currentSelected || this.getHighestUnlockedTemplate(templates);

    this.setData({
      templates: this.markSelectedTemplate(templates, nextSelected ? nextSelected.id : ""),
      selectedTemplateId: nextSelected ? nextSelected.id : "",
      selectedTemplateUrl: nextSelected ? nextSelected.thumbUrl || nextSelected.url : "",
      selectedTemplateFileID: nextSelected ? nextSelected.fileID : "",
      hasManualTemplateSelection: options.preferHighest ? false : this.data.hasManualTemplateSelection,
    });
  },

  getHighestUnlockedTemplate(templates) {
    return templates
      .filter((item) => !item.locked)
      .sort((a, b) => Number(b.unlockThreshold || 0) - Number(a.unlockThreshold || 0))[0];
  },

  async getPosterBackgroundSrc() {
    const fileID = this.data.selectedTemplateFileID;
    const url = this.data.selectedTemplateUrl;

    if (fileID) {
      const downloadedPath = await this.downloadCloudFile(fileID);

      if (downloadedPath) {
        return downloadedPath;
      }
    }

    if (!url) {
      return "";
    }

    if (!this.isCloudFileID(url)) {
      return url;
    }

    try {
      const urlRes = await wx.cloud.getTempFileURL({
        fileList: [url],
      });
      const file = urlRes.fileList && urlRes.fileList[0];

      return file && file.status === 0 ? file.tempFileURL : "";
    } catch (err) {
      console.warn("selected poster background unavailable", err);
      return "";
    }
  },

  findNewlyUnlockedTemplates(previousDistance, nextDistance) {
    return this.data.templates
      .filter((template) => {
        const threshold = Number(template.unlockThreshold || 0);

        return threshold > previousDistance && threshold <= nextDistance;
      })
      .sort((a, b) => Number(b.unlockThreshold || 0) - Number(a.unlockThreshold || 0));
  },

  showTemplateUnlockCongrats(previousDistance, nextDistance) {
    const newlyUnlocked = this.findNewlyUnlockedTemplates(previousDistance, nextDistance);
    const topTemplate = newlyUnlocked[0];

    if (!topTemplate) {
      return;
    }

    wx.showModal({
      title: "新模板已解锁",
      content: `恭喜！本月跑量已达 ${this.formatDistance(nextDistance)}km，已解锁「${topTemplate.name}」。`,
      showCancel: false,
    });
  },

  generatePoster(posterData) {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .in(this)
        .select("#posterCanvas")
        .fields({ node: true, size: true })
        .exec(async (res) => {
          const canvas = res && res[0] && res[0].node;

          if (!canvas) {
            reject(new Error("poster canvas not found"));
            return;
          }

          try {
            const pixelRatio = this.getPosterPixelRatio();
            const screenshotPreviewPath = await this.createScreenshotPreviewImage(
              canvas,
              posterData.screenshotPath
            );

            const ctx = this.resetCanvas(canvas, POSTER_WIDTH, POSTER_HEIGHT, pixelRatio);
            await this.drawPoster(ctx, canvas, {
              ...posterData,
              screenshotPath: screenshotPreviewPath || posterData.screenshotPath,
              screenshotPrepared: !!screenshotPreviewPath,
            });

            const tempFilePath = await this.canvasToImage(canvas);
            resolve(tempFilePath);
          } catch (err) {
            reject(err);
          }
        });
    });
  },

  async drawPoster(ctx, canvas, posterData) {
    const { screenshotPath, distance, elevation, score, nickName, isGroupTraining, screenshotPrepared } = posterData;
    const preparedScreenshotPath = await this.prepareCanvasImageSrc(screenshotPath);
    const screenshot = await this.loadCanvasImage(canvas, preparedScreenshotPath);
    const backgroundSrc = await this.getPosterBackgroundSrc();
    const backgroundPath = backgroundSrc ? await this.prepareCanvasImageSrc(backgroundSrc) : "";
    const background = backgroundPath
      ? await this.loadCanvasImage(canvas, backgroundPath).catch((err) => {
          console.warn("load poster background failed", err);
          return null;
        })
      : null;

    ctx.clearRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

    this.drawPosterBackground(ctx, background);

    ctx.fillStyle = "#ff6a2a";
    ctx.font = "bold 28px sans-serif";
    this.drawReadableText(ctx, "TODAY CHECK-IN", 54, 80, {
      fillStyle: "#ff7a3d",
      strokeStyle: "rgba(0, 0, 0, 0.48)",
      lineWidth: 4,
      shadowBlur: 8,
    });

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 58px sans-serif";
    this.drawReadableText(ctx, "跑团打卡完成", 54, 148, {
      fillStyle: "#ffffff",
      strokeStyle: "rgba(0, 0, 0, 0.62)",
      lineWidth: 7,
      shadowBlur: 12,
    });

    ctx.fillStyle = "#22e07a";
    this.roundRect(ctx, 54, 176, 116, 10, 5);
    ctx.fill();

    this.drawScreenshotFrame(
      ctx,
      screenshot,
      SCREENSHOT_FRAME.x,
      SCREENSHOT_FRAME.y,
      SCREENSHOT_FRAME.width,
      SCREENSHOT_FRAME.height,
      screenshotPrepared
    );

    this.drawMetric(ctx, {
      x: 54,
      y: 842,
      label: "距离",
      value: this.formatDistance(distance),
      unit: "km",
    });
    this.drawMetric(ctx, {
      x: 282,
      y: 842,
      label: "爬升",
      value: String(elevation),
      unit: "m",
    });
    this.drawMetric(ctx, {
      x: 510,
      y: 842,
      label: "积分",
      value: String(score),
      unit: "pts",
    });

    if (isGroupTraining) {
      this.drawGroupTrainingBadge(ctx, 496, 1016);
    }

    ctx.font = "bold 30px sans-serif";
    this.drawReadableText(ctx, `打卡人：${nickName}`, 54, 1092, {
      fillStyle: "#ffffff",
      strokeStyle: "rgba(0, 0, 0, 0.66)",
      lineWidth: 5,
      shadowBlur: 10,
    });

    ctx.font = "24px sans-serif";
    this.drawReadableText(ctx, "Westlake Running Club", 54, 1148, {
      fillStyle: "rgba(255, 255, 255, 0.86)",
      strokeStyle: "rgba(0, 0, 0, 0.54)",
      lineWidth: 4,
      shadowBlur: 8,
    });
  },

  drawPosterBackground(ctx, background) {
    if (background) {
      ctx.drawImage(background, 0, 0, POSTER_WIDTH, POSTER_HEIGHT);
    } else {
      ctx.fillStyle = DEFAULT_POSTER_BG;
      ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
    }

    const overlay = ctx.createLinearGradient(0, 0, 0, POSTER_HEIGHT);
    overlay.addColorStop(0, "rgba(0, 0, 0, 0.18)");
    overlay.addColorStop(0.5, "rgba(0, 0, 0, 0.1)");
    overlay.addColorStop(1, "rgba(0, 0, 0, 0.36)");
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
  },

  drawScreenshotFrame(ctx, screenshot, x, y, width, height, isPrepared = false) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 16;
    this.roundRect(ctx, x - 12, y - 12, width + 24, height + 24, 22);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fill();
    ctx.restore();

    if (isPrepared) {
      this.drawCoverImage(ctx, screenshot, x, y, width, height, 14);
      return;
    }

    this.drawFitWidthImage(ctx, screenshot, x, y, width, height, 14);
  },

  drawMetric(ctx, metric) {
    this.roundRect(ctx, metric.x, metric.y, 186, 154, 14);
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = "bold 26px sans-serif";
    this.drawReadableText(ctx, metric.label, metric.x + 24, metric.y + 42, {
      fillStyle: "rgba(255, 255, 255, 0.88)",
      strokeStyle: "rgba(0, 0, 0, 0.5)",
      lineWidth: 3,
      shadowBlur: 6,
    });

    ctx.font = "bold 54px sans-serif";
    this.drawReadableText(ctx, metric.value, metric.x + 24, metric.y + 108, {
      fillStyle: "#22e07a",
      strokeStyle: "rgba(0, 0, 0, 0.7)",
      lineWidth: 6,
      shadowBlur: 12,
    });

    ctx.font = "bold 22px sans-serif";
    this.drawReadableText(ctx, metric.unit, metric.x + 24, metric.y + 138, {
      fillStyle: "rgba(255, 255, 255, 0.82)",
      strokeStyle: "rgba(0, 0, 0, 0.55)",
      lineWidth: 3,
      shadowBlur: 6,
    });
  },

  drawGroupTrainingBadge(ctx, x, y) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    this.roundRect(ctx, x, y, 200, 58, 29);
    ctx.fillStyle = "rgba(255, 106, 42, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = "bold 25px sans-serif";
    this.drawReadableText(ctx, "🔥 团练达成", x + 22, y + 38, {
      fillStyle: "#ffffff",
      strokeStyle: "rgba(0, 0, 0, 0.45)",
      lineWidth: 3,
      shadowBlur: 5,
    });
    ctx.restore();
  },

  drawReadableText(ctx, text, x, y, options = {}) {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.shadowColor = options.shadowColor || "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = options.shadowBlur || 6;
    ctx.shadowOffsetX = options.shadowOffsetX || 0;
    ctx.shadowOffsetY = options.shadowOffsetY || 3;
    ctx.strokeStyle = options.strokeStyle || "rgba(0, 0, 0, 0.55)";
    ctx.lineWidth = options.lineWidth || 4;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = options.fillStyle || "#ffffff";
    ctx.fillText(text, x, y);
    ctx.restore();
  },

  drawCoverImage(ctx, image, x, y, width, height, radius) {
    const imageRatio = image.width / image.height;
    const boxRatio = width / height;
    let sourceWidth = image.width;
    let sourceHeight = image.height;
    let sourceX = 0;
    let sourceY = 0;

    if (imageRatio > boxRatio) {
      sourceWidth = image.height * boxRatio;
      sourceX = (image.width - sourceWidth) / 2;
    } else {
      sourceHeight = image.width / boxRatio;
      sourceY = (image.height - sourceHeight) / 2;
    }

    ctx.save();
    this.roundRect(ctx, x, y, width, height, radius);
    ctx.clip();
    ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
    ctx.restore();
  },

  drawContainImage(ctx, image, x, y, width, height, radius) {
    const imageRatio = image.width / image.height;
    const boxRatio = width / height;
    let targetWidth = width;
    let targetHeight = height;
    let targetX = x;
    let targetY = y;

    if (imageRatio > boxRatio) {
      targetHeight = width / imageRatio;
      targetY = y + (height - targetHeight) / 2;
    } else {
      targetWidth = height * imageRatio;
      targetX = x + (width - targetWidth) / 2;
    }

    ctx.save();
    this.roundRect(ctx, x, y, width, height, radius);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillRect(x, y, width, height);
    ctx.drawImage(image, targetX, targetY, targetWidth, targetHeight);
    ctx.restore();
  },

  drawFitWidthImage(ctx, image, x, y, width, height, radius) {
    const imageRatio = image.width / image.height;
    const boxRatio = width / height;
    const targetWidth = width;
    const targetHeight = width / imageRatio;
    const targetX = x;
    const targetY = y + (height - targetHeight) / 2;

    ctx.save();
    this.roundRect(ctx, x, y, width, height, radius);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillRect(x, y, width, height);

    if (targetHeight > height) {
      const sourceWidth = image.width;
      const sourceHeight = Math.min(image.height, image.width / boxRatio);
      const sourceX = 0;
      const sourceY = Math.max(0, (image.height - sourceHeight) * 0.18);

      ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
    } else {
      ctx.drawImage(image, targetX, targetY, targetWidth, targetHeight);
    }
    ctx.restore();
  },

  loadCanvasImage(canvas, src) {
    return new Promise((resolve, reject) => {
      const image = canvas.createImage();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  },

  async prepareUploadedScreenshot(src) {
    const compressedPath = await this.compressImageForPoster(src);

    return compressedPath || src;
  },

  async compressImageForPoster(src) {
    try {
      const info = await this.getImageInfo(src);
      const width = Number(info.width || 0);
      const height = Number(info.height || 0);
      const size = this.getCompressedImageSize(width, height);
      const options = {
        src,
        quality: 70,
      };

      if (size.width && size.height) {
        options.compressedWidth = size.width;
        options.compressedHeight = size.height;
      }

      return await this.compressImage(options);
    } catch (err) {
      console.warn("screenshot compress failed", err);
      return src;
    }
  },

  getCompressedImageSize(width, height) {
    if (!width || !height) {
      return {};
    }

    const scale = Math.min(
      1,
      SCREENSHOT_MAX_WIDTH / width,
      SCREENSHOT_MAX_HEIGHT / height
    );

    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  },

  getImageInfo(src) {
    return new Promise((resolve, reject) => {
      wx.getImageInfo({
        src,
        success: resolve,
        fail: reject,
      });
    });
  },

  compressImage(options) {
    return new Promise((resolve, reject) => {
      wx.compressImage({
        ...options,
        success: (res) => resolve(res.tempFilePath || options.src),
        fail: reject,
      });
    });
  },

  async createScreenshotPreviewImage(canvas, src) {
    try {
      const preparedSrc = await this.prepareCanvasImageSrc(src);
      const image = await this.loadCanvasImage(canvas, preparedSrc);
      const pixelRatio = Math.min(this.getPosterPixelRatio(), SCREENSHOT_PREVIEW_SCALE);
      const ctx = this.resetCanvas(
        canvas,
        SCREENSHOT_FRAME.width,
        SCREENSHOT_FRAME.height,
        pixelRatio
      );

      this.drawFitWidthImage(
        ctx,
        image,
        0,
        0,
        SCREENSHOT_FRAME.width,
        SCREENSHOT_FRAME.height,
        0
      );

      return await this.canvasToImage(canvas, {
        width: SCREENSHOT_FRAME.width,
        height: SCREENSHOT_FRAME.height,
        exportScale: pixelRatio,
        quality: 0.82,
      });
    } catch (err) {
      console.warn("screenshot preview render failed", err);
      return "";
    }
  },

  resetCanvas(canvas, width, height, pixelRatio) {
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);

    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(pixelRatio, pixelRatio);

    return ctx;
  },

  getPosterPixelRatio() {
    const systemInfo = wx.getSystemInfoSync();
    const rawPixelRatio = systemInfo.pixelRatio || 1;

    return Math.max(1, Math.min(rawPixelRatio, POSTER_MAX_PIXEL_RATIO));
  },

  async prepareCanvasImageSrc(src) {
    if (!src || src.indexOf("http") !== 0) {
      return src;
    }

    try {
      const res = await new Promise((resolve, reject) => {
        wx.downloadFile({
          url: src,
          success: resolve,
          fail: reject,
        });
      });

      return res.statusCode === 200 ? res.tempFilePath : "";
    } catch (err) {
      console.warn("download canvas image failed", err);
      return "";
    }
  },

  canvasToImage(canvas, options = {}) {
    const width = options.width || POSTER_WIDTH;
    const height = options.height || POSTER_HEIGHT;
    const exportScale = options.exportScale || POSTER_EXPORT_SCALE;
    const quality = options.quality || 0.9;

    return new Promise((resolve, reject) => {
      wx.canvasToTempFilePath(
        {
          canvas,
          width,
          height,
          destWidth: Math.round(width * exportScale),
          destHeight: Math.round(height * exportScale),
          fileType: "jpg",
          quality,
          success: (res) => resolve(res.tempFilePath),
          fail: reject,
        },
        this
      );
    });
  },

  roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  },

  formatDistance(distance) {
    return Number(distance).toFixed(2).replace(/\.00$/, "");
  },

  closePosterModal() {
    this.setData({
      showPosterModal: false,
    });
  },

  async sharePoster() {
    if (!this.data.posterTempUrl || !this.data.pendingRecordId) {
      wx.showToast({
        title: "海报还没准备好",
        icon: "none",
      });
      return;
    }

    try {
      await this.showShareImageMenu(this.data.posterTempUrl);
      wx.showLoading({
        title: "积分生效中",
        mask: true,
      });
      await this.confirmCheckinRecord(this.data.pendingRecordId);
      wx.hideLoading();
      this.clearCheckinForm();
      wx.showModal({
        title: "打卡成功",
        content: "打卡成功！积分已到账。",
        showCancel: false,
      });
    } catch (err) {
      wx.hideLoading();
      if (err && err.errMsg && err.errMsg.indexOf("cancel") > -1) {
        return;
      }
      console.error("share poster failed", err);
      wx.showModal({
        title: "操作未完成",
        content: this.getConfirmErrorMessage(err),
        showCancel: false,
      });
    }
  },

  showShareImageMenu(path) {
    return new Promise((resolve, reject) => {
      wx.showShareImageMenu({
        path,
        success: resolve,
        fail: reject,
      });
    });
  },

  async confirmCheckinRecord(recordId) {
    const res = await wx.cloud.callFunction({
      name: "confirmCheckin",
      data: {
        recordId,
      },
    });
    const result = res.result || {};

    if (!result.success) {
      throw new Error(result.message || "confirmCheckin failed");
    }
  },

  clearCheckinForm() {
    const completedDistance = Number(this.data.distance || 0);
    const previousMonthDistance = Number(this.data.currentMonthDistance || 0);
    const nextMonthDistance = Number((previousMonthDistance + completedDistance).toFixed(2));

    this.setData({
      distance: "",
      elevation: "0",
      isGroupTraining: false,
      screenshotPath: "",
      scorePreview: 0,
      posterTempUrl: "",
      pendingRecordId: "",
      showPosterModal: false,
      currentMonthDistance: nextMonthDistance,
    });
    this.applyTemplateUnlockState(nextMonthDistance, { preferHighest: true });
    this.showTemplateUnlockCongrats(previousMonthDistance, nextMonthDistance);
  },

  async submitCheckin() {
    const errorMessage = this.validateForm();
    if (errorMessage) {
      wx.showToast({
        title: errorMessage,
        icon: "none",
      });
      return;
    }

    this.setData({
      submitting: true,
    });
    wx.showLoading({
      title: "提交中",
      mask: true,
    });

    let recordSaved = false;

    try {
      const distance = Number(this.data.distance);
      const elevation = this.normalizeElevation();
      const isGroupTraining = this.data.isGroupTraining;
      const score = this.calculateScore(distance, elevation, isGroupTraining);
      const currentUser = app.globalData.userInfo || this.data.userInfo;
      const nickName = currentUser.nickname || currentUser.nickName;
      const screenshotPath = this.data.screenshotPath;

      const submitRes = await wx.cloud.callFunction({
        name: "submitCheckin",
        data: {
          nickName,
          distance,
          elevation,
          score,
          isGroupTraining,
        },
      });
      const submitResult = submitRes.result || {};

      if (!submitResult.success) {
        throw new Error(submitResult.message || "submitCheckin failed");
      }

      if (submitResult.openid) {
        app.globalData.openid = submitResult.openid;
        this.setData({
          openid: submitResult.openid,
        });
      }
      recordSaved = true;

      wx.showLoading({
        title: "生成海报",
        mask: true,
      });

      const posterTempUrl = await this.generatePoster({
        screenshotPath,
        distance,
        elevation,
        score,
        nickName,
        isGroupTraining,
      });

      wx.hideLoading();
      this.setData({
        posterTempUrl,
        pendingRecordId: submitResult.id,
        showPosterModal: true,
      });
    } catch (err) {
      console.error("submit checkin failed", err);
      wx.hideLoading();
      if (recordSaved) {
        wx.showModal({
          title: "打卡已提交",
          content: this.getPosterErrorMessage(err),
          showCancel: false,
        });
      } else {
        wx.showModal({
          title: "提交失败",
          content: this.getSubmitErrorMessage(err),
          showCancel: false,
        });
      }
    } finally {
      this.setData({
        submitting: false,
      });
    }
  },
});
