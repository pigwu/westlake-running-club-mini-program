let appConfig = require("./config");

try {
  appConfig = require("./config.local");
} catch (err) {}

const envList = appConfig.envList || [];
const isMac = appConfig.isMac === true;

module.exports = {
  envList,
  isMac,
};
