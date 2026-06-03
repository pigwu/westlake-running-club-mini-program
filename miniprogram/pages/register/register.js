const app = getApp();
const db = wx.cloud.database();

Page({
  data: {
    realName: "",
    nickname: "",
    submitting: false,
  },

  onRealNameInput(e) {
    this.setData({
      realName: e.detail.value,
    });
  },

  onNicknameInput(e) {
    this.setData({
      nickname: e.detail.value,
    });
  },

  async onSubmit() {
    const realName = this.data.realName.trim();
    const nickname = this.data.nickname.trim();

    if (!realName || !nickname) {
      wx.showToast({
        title: "请填写完整信息",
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

    try {
      const openid = await this.getOpenid();
      const userData = {
        realName,
        nickname,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate(),
      };
      const addRes = await db.collection("users").add({
        data: userData,
      });

      const localUserInfo = {
        _id: addRes._id,
        ...(openid ? { _openid: openid } : {}),
        realName,
        nickname,
      };
      app.globalData.userInfo = {
        ...localUserInfo,
      };
      wx.setStorageSync("userInfo", localUserInfo);

      wx.switchTab({
        url: "/pages/index/index",
      });
    } catch (err) {
      console.error("register failed", err);
      wx.showToast({
        title: "提交失败，请重试",
        icon: "none",
      });
    } finally {
      wx.hideLoading();
      this.setData({
        submitting: false,
      });
    }
  },

  async getOpenid() {
    if (app.globalData.openid) {
      return app.globalData.openid;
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
      console.warn("login cloud function unavailable", err);
      return "";
    }
  },
});
