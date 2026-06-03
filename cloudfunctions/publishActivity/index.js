const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const ACTIVITY_TYPES = ["训练计划", "线下活动"];
const ACTIVITY_COLLECTION = "club_activities";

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

async function ensureActivityCollection() {
  try {
    await db.createCollection(ACTIVITY_COLLECTION);
  } catch (err) {
    if (!isCollectionAlreadyExistsError(err)) {
      throw err;
    }
  }
}

async function addActivityRecord(record) {
  try {
    return await db.collection(ACTIVITY_COLLECTION).add({
      data: record,
    });
  } catch (err) {
    if (!isCollectionNotExistsError(err)) {
      throw err;
    }

    await ensureActivityCollection();
    return db.collection(ACTIVITY_COLLECTION).add({
      data: record,
    });
  }
}

function normalizeText(value) {
  return String(value || "").trim();
}

async function getAdminUser(openid) {
  const userRes = await db
    .collection("users")
    .where({
      _openid: openid,
    })
    .limit(1)
    .get();
  const user = userRes.data && userRes.data[0];

  if (!user || (user.isAdmin !== true && user.role !== "admin")) {
    return null;
  }

  return user;
}

function validateActivity(data) {
  const title = normalizeText(data.title);
  const type = normalizeText(data.type);
  const date = normalizeText(data.date);
  const location = normalizeText(data.location);
  const coverImageUrl = normalizeText(data.coverImageUrl);
  const description = normalizeText(data.description);

  if (!title) {
    return { message: "请填写标题" };
  }
  if (!ACTIVITY_TYPES.includes(type)) {
    return { message: "活动类型不合法" };
  }
  if (!date) {
    return { message: "请选择日期" };
  }
  if (!location) {
    return { message: "请填写地点" };
  }
  if (!description) {
    return { message: "请填写详情" };
  }
  if (coverImageUrl && coverImageUrl.indexOf("cloud://") !== 0) {
    return { message: "封面图地址不合法" };
  }

  return {
    data: {
      title,
      type,
      date,
      location,
      coverImageUrl,
      description,
    },
  };
}

exports.main = async (event = {}) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const action = normalizeText(event.action || "publish");

  if (!openid) {
    return {
      success: false,
      message: "openid is empty",
    };
  }

  const adminUser = await getAdminUser(openid);
  if (!adminUser) {
    return {
      success: false,
      message: "仅管理员可发布活动",
    };
  }

  if (action === "checkAdmin") {
    return {
      success: true,
      isAdmin: true,
    };
  }

  const validated = validateActivity(event);
  if (!validated.data) {
    return {
      success: false,
      message: validated.message,
    };
  }

  const addRes = await addActivityRecord({
    ...validated.data,
    _openid: openid,
    publisherId: adminUser._id || "",
    createTime: db.serverDate(),
    updateTime: db.serverDate(),
  });

  return {
    success: true,
    id: addRes._id,
  };
};
