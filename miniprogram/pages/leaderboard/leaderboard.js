const tabs = [
  { label: "日榜", value: "daily" },
  { label: "周榜", value: "weekly" },
  { label: "月榜", value: "monthly" },
  { label: "年榜", value: "yearly" },
];

Page({
  data: {
    tabs,
    activeRange: "daily",
    loading: false,
    leaderboard: [],
  },

  onLoad() {
    this.fetchLeaderboard();
  },

  onPullDownRefresh() {
    this.fetchLeaderboard().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  switchTab(e) {
    const range = e.currentTarget.dataset.range;

    if (!range || range === this.data.activeRange) {
      return;
    }

    this.setData({
      activeRange: range,
      leaderboard: [],
    });
    this.fetchLeaderboard();
  },

  async fetchLeaderboard() {
    this.setData({
      loading: true,
    });

    try {
      const res = await wx.cloud.callFunction({
        name: "getLeaderboard",
        data: {
          timeRange: this.data.activeRange,
        },
      });
      const list = (res.result && res.result.list) || [];

      this.setData({
        leaderboard: list.map((item) => ({
          ...item,
          rankClass: this.getRankClass(item.rank),
          rankIcon: this.getRankIcon(item.rank),
        })),
      });
    } catch (err) {
      console.error("fetch leaderboard failed", err);
      wx.showToast({
        title: "榜单加载失败",
        icon: "none",
      });
    } finally {
      this.setData({
        loading: false,
      });
    }
  },

  getRankClass(rank) {
    if (rank === 1) {
      return "gold";
    }
    if (rank === 2) {
      return "silver";
    }
    if (rank === 3) {
      return "bronze";
    }
    return "normal";
  },

  getRankIcon(rank) {
    if (rank === 1) {
      return "冠";
    }
    if (rank === 2) {
      return "银";
    }
    if (rank === 3) {
      return "铜";
    }
    return rank;
  },
});
