# Westlake Running Club Mini Program

一个基于微信原生小程序和微信云开发的跑团打卡工具，包含打卡海报、积分排行、海报模板解锁、活动与训练计划发布等能力。

## 功能

- 首页打卡：上传运动截图、填写里程/爬升、团练加分、生成分享海报。
- 海报模板：从云数据库读取模板配置，按当月跑量门槛解锁。
- 排行榜：日榜、周榜、月榜、年榜，云函数聚合统计有效打卡记录。
- 活动与计划：训练计划与线下活动双 Tab 展示，管理员可发布内容。
- 云函数鉴权：打卡提交、积分生效、排行榜聚合、活动发布均通过云函数完成关键写入。

## 技术栈

- 微信小程序原生框架：WXML / WXSS / JavaScript
- 微信云开发：云数据库、云函数、云存储

## 本地配置

复制示例配置为本地配置：

```bash
cp miniprogram/config.example.js miniprogram/config.local.js
```

然后在 `miniprogram/config.local.js` 中填入自己的云环境 ID：

```js
const cloudEnvId = "your-cloud-env-id";
```

`miniprogram/config.local.js` 和 `project.private.config.json` 已加入 `.gitignore`，不要提交真实云环境和本地开发配置。

## 云数据库集合

建议创建以下集合：

- `users`：用户资料，管理员可通过 `isAdmin: true` 标记。
- `checkin_records`：打卡记录，包含 `status: "pending" | "valid"`。
- `app_settings`：海报模板配置。
- `club_activities`：训练计划与线下活动。

参考权限：

```json
{
  "users": {
    "read": "doc._openid == auth.openid",
    "write": "doc._openid == auth.openid"
  },
  "checkin_records": {
    "read": "doc._openid == auth.openid",
    "write": false
  },
  "app_settings": {
    "read": true,
    "write": false
  },
  "club_activities": {
    "read": true,
    "write": false
  }
}
```

## 云函数

需要部署以下云函数：

- `login`
- `submitCheckin`
- `confirmCheckin`
- `getLeaderboard`
- `publishActivity`

如果使用 `uploadCloudFunction.sh`，请先设置：

```bash
export cloudEnvId=your-cloud-env-id
export installPath=/path/to/cli
export projectPath=/path/to/project
```

## 海报模板配置

在 `app_settings` 集合中添加一条记录：

```json
{
  "key": "poster_theme",
  "templates": [
    {
      "id": 1,
      "name": "湖畔疾风",
      "url": "cloud://your-file-id",
      "unlockThreshold": 0
    }
  ]
}
```

`unlockThreshold` 是当月有效跑量解锁门槛，单位为 km。

## License

MIT
