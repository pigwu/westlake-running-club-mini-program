const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const CHECKIN_COLLECTION = "checkin_records";

function getErrorMessage(err) {
  return String((err && (err.errMsg || err.message)) || "").toLowerCase();
}

function isCollectionNotExistsError(err) {
  const message = getErrorMessage(err);

  return (
    message.indexOf("collection not exists") > -1 ||
    message.indexOf("collection not exist") > -1 ||
    message.indexOf("collection does not exist") > -1
  );
}

function isCollectionAlreadyExistsError(err) {
  const message = getErrorMessage(err);

  return (
    message.indexOf("collection already exists") > -1 ||
    message.indexOf("collection already exist") > -1
  );
}

async function ensureCheckinCollection() {
  try {
    await db.createCollection(CHECKIN_COLLECTION);
  } catch (err) {
    if (!isCollectionAlreadyExistsError(err)) {
      throw err;
    }
  }
}

async function addCheckinRecord(record) {
  try {
    return await db.collection(CHECKIN_COLLECTION).add({
      data: record,
    });
  } catch (err) {
    if (!isCollectionNotExistsError(err)) {
      throw err;
    }

    await ensureCheckinCollection();
    return db.collection(CHECKIN_COLLECTION).add({
      data: record,
    });
  }
}

function calculateScore(distance, elevation, isGroupTraining) {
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

  return distanceScore + Math.floor(elevation / 500) * 3 + (isGroupTraining ? 2 : 0);
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const nickName = String(event.nickName || "").trim();
  const distance = Number(event.distance);
  const elevation = Number(event.elevation || 0);
  const isGroupTraining = event.isGroupTraining === true;
  const score = calculateScore(distance, elevation, isGroupTraining);

  if (!openid) {
    return {
      success: false,
      message: "openid is empty",
    };
  }

  if (!nickName) {
    return {
      success: false,
      message: "nickName is required",
    };
  }

  if (!Number.isFinite(distance) || distance <= 0) {
    return {
      success: false,
      message: "distance is invalid",
    };
  }

  if (!Number.isFinite(elevation) || elevation < 0) {
    return {
      success: false,
      message: "elevation is invalid",
    };
  }

  const addRes = await addCheckinRecord({
    _openid: openid,
    nickName,
    distance,
    elevation,
    score,
    isGroupTraining,
    status: "pending",
    createTime: db.serverDate(),
    updateTime: db.serverDate(),
  });

  return {
    success: true,
    id: addRes._id,
    openid,
  };
};
