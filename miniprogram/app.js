let appConfig = require("./config");

try {
  appConfig = require("./config.local");
} catch (err) {}

App({
  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
      return;
    }

    wx.cloud.init({
      env: appConfig.cloudEnvId,
      traceUser: true,
    });
  },

  globalData: {
    openid: "",
    userInfo: null,
  },
});
