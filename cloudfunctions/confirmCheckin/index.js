const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const recordId = String(event.recordId || "").trim();

  if (!openid) {
    return {
      success: false,
      message: "openid is empty",
    };
  }

  if (!recordId) {
    return {
      success: false,
      message: "recordId is required",
    };
  }

  const recordRes = await db.collection("checkin_records").doc(recordId).get();
  const record = recordRes.data;

  if (!record || record._openid !== openid) {
    return {
      success: false,
      message: "record not found",
    };
  }

  await db.collection("checkin_records").doc(recordId).update({
    data: {
      status: "valid",
      updateTime: db.serverDate(),
    },
  });

  return {
    success: true,
    id: recordId,
  };
};
