const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const $ = db.command.aggregate;

const TIME_RANGES = ["daily", "weekly", "monthly", "yearly"];
const BEIJING_OFFSET = 8 * 60 * 60 * 1000;

function getBeijingRange(timeRange) {
  const now = new Date();
  const beijingNow = new Date(now.getTime() + BEIJING_OFFSET);
  const year = beijingNow.getUTCFullYear();
  const month = beijingNow.getUTCMonth();
  const date = beijingNow.getUTCDate();
  let startUtcMs;
  let endUtcMs;

  if (timeRange === "daily") {
    startUtcMs = Date.UTC(year, month, date) - BEIJING_OFFSET;
    endUtcMs = Date.UTC(year, month, date + 1) - BEIJING_OFFSET;
  } else if (timeRange === "weekly") {
    const day = beijingNow.getUTCDay() || 7;
    startUtcMs = Date.UTC(year, month, date - day + 1) - BEIJING_OFFSET;
    endUtcMs = Date.UTC(year, month, date - day + 8) - BEIJING_OFFSET;
  } else if (timeRange === "monthly") {
    startUtcMs = Date.UTC(year, month, 1) - BEIJING_OFFSET;
    endUtcMs = Date.UTC(year, month + 1, 1) - BEIJING_OFFSET;
  } else {
    startUtcMs = Date.UTC(year, 0, 1) - BEIJING_OFFSET;
    endUtcMs = Date.UTC(year + 1, 0, 1) - BEIJING_OFFSET;
  }

  return {
    start: new Date(startUtcMs),
    end: new Date(endUtcMs),
  };
}

exports.main = async (event = {}) => {
  const timeRange = TIME_RANGES.includes(event.timeRange)
    ? event.timeRange
    : "daily";
  const { start, end } = getBeijingRange(timeRange);

  const result = await db
    .collection("checkin_records")
    .aggregate()
    .match({
      status: "valid",
      createTime: db.command.gte(start).and(db.command.lt(end)),
    })
    .group({
      _id: "$_openid",
      nickName: $.last("$nickName"),
      totalDistance: $.sum("$distance"),
      totalScore: $.sum("$score"),
    })
    .sort({
      totalScore: -1,
      totalDistance: -1,
    })
    .limit(50)
    .end();

  const list = result.list.map((item, index) => ({
    rank: index + 1,
    openid: item._id,
    nickName: item.nickName || "匿名跑者",
    totalDistance: Number((item.totalDistance || 0).toFixed(2)),
    totalScore: item.totalScore || 0,
  }));

  return {
    timeRange,
    start,
    end,
    list,
  };
};
