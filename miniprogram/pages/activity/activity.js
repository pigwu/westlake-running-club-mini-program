const db = wx.cloud.database();

const ACTIVITY_TYPES = {
  plan: "训练计划",
  event: "线下活动",
};

Page({
  data: {
    activeTab: "plan",
    isPlanTab: true,
    isEventTab: false,
    tabs: [
      { label: "训练计划", value: "plan" },
      { label: "精彩活动", value: "event" },
    ],
    loading: false,
    plans: [],
    events: [],
    selectedActivity: null,
    showDetailModal: false,
    showPublishPanel: false,
    isAdmin: false,
    publishing: false,
    form: {
      title: "",
      type: "训练计划",
      isPlanType: true,
      isEventType: false,
      date: "",
      location: "",
      description: "",
      coverTempPath: "",
    },
  },

  onLoad() {
    this.checkAdmin();
    this.fetchActivities();
  },

  onPullDownRefresh() {
    this.fetchActivities().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async checkAdmin() {
    const app = getApp();
    const userInfo = app.globalData.userInfo || wx.getStorageSync("userInfo") || {};
    const localIsAdmin = userInfo.isAdmin === true || userInfo.role === "admin";

    this.setData({
      isAdmin: localIsAdmin,
    });

    try {
      const openid = await this.getOpenidForAdminCheck(userInfo);

      if (!openid) {
        return;
      }

      const userRes = await db
        .collection("users")
        .where({
          _openid: openid,
        })
        .limit(1)
        .get();
      const latestUserInfo = userRes.data && userRes.data[0];

      if (!latestUserInfo) {
        return;
      }

      app.globalData.userInfo = latestUserInfo;
      wx.setStorageSync("userInfo", latestUserInfo);
      this.setData({
        isAdmin: latestUserInfo.isAdmin === true || latestUserInfo.role === "admin",
      });
    } catch (err) {
      console.warn("admin status refresh failed", err);
    }
  },

  async getOpenidForAdminCheck(userInfo = {}) {
    const app = getApp();

    if (app.globalData.openid) {
      return app.globalData.openid;
    }

    if (userInfo._openid) {
      app.globalData.openid = userInfo._openid;
      return userInfo._openid;
    }

    try {
      const loginRes = await wx.cloud.callFunction({
        name: "login",
      });
      const openid = loginRes.result && loginRes.result.openid;

      if (openid) {
        app.globalData.openid = openid;
      }

      return openid || "";
    } catch (err) {
      console.warn("login unavailable for admin check", err);
      return "";
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;

    if (!tab || tab === this.data.activeTab) {
      return;
    }

    this.setData({
      activeTab: tab,
      isPlanTab: tab === "plan",
      isEventTab: tab === "event",
    });
  },

  async fetchActivities() {
    this.setData({
      loading: true,
    });

    try {
      const res = await db
        .collection("club_activities")
        .orderBy("date", "desc")
        .get();
      const activities = await this.resolveActivityImages(res.data || []);
      const formattedActivities = activities.map((item) => ({
        ...item,
        dateText: this.formatDate(item.date),
        descriptionPreview: this.getDescriptionPreview(item.description),
      }));

      this.setData({
        plans: formattedActivities.filter((item) => item.type === ACTIVITY_TYPES.plan),
        events: formattedActivities.filter((item) => item.type === ACTIVITY_TYPES.event),
      });
    } catch (err) {
      console.error("fetch activities failed", err);
      if (this.isCollectionNotExistsError(err)) {
        this.setData({
          plans: [],
          events: [],
        });
        return;
      }

      wx.showToast({
        title: "活动加载失败",
        icon: "none",
      });
    } finally {
      this.setData({
        loading: false,
      });
    }
  },

  async resolveActivityImages(activities) {
    const fileIDs = activities
      .map((item) => item.coverImageUrl)
      .filter((url) => this.isCloudFileID(url));
    let urlMap = {};

    if (fileIDs.length) {
      try {
        const res = await wx.cloud.getTempFileURL({
          fileList: fileIDs,
        });
        urlMap = (res.fileList || []).reduce((map, file) => {
          if (file.status === 0 && file.fileID && file.tempFileURL) {
            map[file.fileID] = file.tempFileURL;
          }
          return map;
        }, {});
      } catch (err) {
        console.warn("activity image temp url unavailable", err);
      }
    }

    return activities.map((item) => ({
      ...item,
      coverDisplayUrl: urlMap[item.coverImageUrl] || item.coverImageUrl,
    }));
  },

  isCloudFileID(url) {
    return typeof url === "string" && url.indexOf("cloud://") === 0;
  },

  isCollectionNotExistsError(err) {
    const message = String((err && (err.errMsg || err.message)) || "").toLowerCase();

    return (
      message.indexOf("collection not exists") > -1 ||
      message.indexOf("collection not exist") > -1 ||
      message.indexOf("collection does not exist") > -1
    );
  },

  formatDate(dateValue) {
    if (!dateValue) {
      return "待定";
    }

    if (typeof dateValue === "string") {
      return dateValue;
    }

    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) {
      return "待定";
    }

    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  },

  getDescriptionPreview(description) {
    const text = String(description || "").trim();

    return text.length > 58 ? `${text.slice(0, 58)}...` : text;
  },

  openActivityDetail(e) {
    const id = e.currentTarget.dataset.id;
    const activity = [...this.data.plans, ...this.data.events].find((item) => item._id === id);

    if (!activity) {
      return;
    }

    this.setData({
      selectedActivity: activity,
      showDetailModal: true,
    });
  },

  closeActivityDetail() {
    this.setData({
      selectedActivity: null,
      showDetailModal: false,
    });
  },

  openPublishPanel() {
    if (!this.data.isAdmin) {
      wx.showToast({
        title: "仅管理员可发布",
        icon: "none",
      });
      return;
    }

    this.setData({
      showPublishPanel: true,
    });
  },

  closePublishPanel() {
    this.setData({
      showPublishPanel: false,
    });
  },

  selectPublishType(e) {
    const type = e.currentTarget.dataset.type;

    this.setData({
      "form.type": type,
      "form.isPlanType": type === ACTIVITY_TYPES.plan,
      "form.isEventType": type === ACTIVITY_TYPES.event,
    });
  },

  onTitleInput(e) {
    this.setData({
      "form.title": e.detail.value,
    });
  },

  onDateChange(e) {
    this.setData({
      "form.date": e.detail.value,
    });
  },

  onLocationInput(e) {
    this.setData({
      "form.location": e.detail.value,
    });
  },

  onDescriptionInput(e) {
    this.setData({
      "form.description": e.detail.value,
    });
  },

  async chooseCoverImage() {
    try {
      const mediaRes = await wx.chooseMedia({
        count: 1,
        mediaType: ["image"],
        sourceType: ["album", "camera"],
        sizeType: ["compressed"],
      });
      const file = mediaRes.tempFiles && mediaRes.tempFiles[0];

      if (!file || !file.tempFilePath) {
        return;
      }

      const compressRes = await wx.compressImage({
        src: file.tempFilePath,
        quality: 70,
      });

      this.setData({
        "form.coverTempPath": compressRes.tempFilePath,
      });
    } catch (err) {
      if (err.errMsg && err.errMsg.indexOf("cancel") > -1) {
        return;
      }
      console.error("choose cover failed", err);
      wx.showToast({
        title: "图片处理失败",
        icon: "none",
      });
    }
  },

  validateForm() {
    const { title, type, date, location, description } = this.data.form;

    if (!title.trim()) {
      return "请填写标题";
    }
    if (!type) {
      return "请选择类型";
    }
    if (!date) {
      return "请选择日期";
    }
    if (!location.trim()) {
      return "请填写地点";
    }
    if (!description.trim()) {
      return "请填写详情";
    }
    return "";
  },

  async publishActivity() {
    const errorMessage = this.validateForm();
    if (errorMessage) {
      wx.showToast({
        title: errorMessage,
        icon: "none",
      });
      return;
    }

    this.setData({
      publishing: true,
    });
    wx.showLoading({
      title: "发布中",
      mask: true,
    });

    try {
      const { title, type, date, location, description, coverTempPath } = this.data.form;
      await this.assertPublishPermission();

      let coverImageUrl = "";

      if (coverTempPath) {
        const ext = this.getFileExt(coverTempPath);
        const cloudPath = `club_activities/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath,
          filePath: coverTempPath,
        });
        coverImageUrl = uploadRes.fileID || "";
      }

      const publishRes = await wx.cloud.callFunction({
        name: "publishActivity",
        data: {
          title: title.trim(),
          type,
          date,
          location: location.trim(),
          coverImageUrl,
          description: description.trim(),
        },
      });
      const publishResult = publishRes.result || {};

      if (!publishResult.success) {
        throw new Error(publishResult.message || "publishActivity failed");
      }

      wx.hideLoading();
      wx.showToast({
        title: "发布成功",
        icon: "none",
      });
      this.resetForm();
      this.closePublishPanel();
      await this.fetchActivities();
    } catch (err) {
      console.error("publish activity failed", err);
      wx.hideLoading();
      wx.showToast({
        title: this.getPublishErrorMessage(err),
        icon: "none",
      });
    } finally {
      this.setData({
        publishing: false,
      });
    }
  },

  async assertPublishPermission() {
    const res = await wx.cloud.callFunction({
      name: "publishActivity",
      data: {
        action: "checkAdmin",
      },
    });
    const result = res.result || {};

    if (!result.success) {
      throw new Error(result.message || "仅管理员可发布活动");
    }
  },

  getFileExt(filePath) {
    const match = String(filePath).match(/\.([a-zA-Z0-9]+)$/);
    return match ? match[1].toLowerCase() : "jpg";
  },

  getPublishErrorMessage(err) {
    const message = (err && (err.errMsg || err.message)) || "";
    const lowerMessage = message.toLowerCase();

    if (
      message.indexOf("STORAGE_EXCEED_AUTHORITY") > -1 ||
      lowerMessage.indexOf("no access right") > -1 ||
      lowerMessage.indexOf("storage") > -1 && lowerMessage.indexOf("authority") > -1
    ) {
      return "云存储无上传权限";
    }

    if (lowerMessage.indexOf("function") > -1) {
      return "请先部署发布云函数";
    }

    if (message.indexOf("仅管理员") > -1) {
      return "仅管理员可发布";
    }

    if (lowerMessage.indexOf("upload") > -1) {
      return "封面上传失败";
    }

    return message || "发布失败";
  },

  resetForm() {
    this.setData({
      form: {
        title: "",
        type: ACTIVITY_TYPES.plan,
        isPlanType: true,
        isEventType: false,
        date: "",
        location: "",
        description: "",
        coverTempPath: "",
      },
    });
  },
});
