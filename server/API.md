# onefordone-server API

Base URL 示例：`https://onefordone.example.com`。除标注 **公开** 的接口外，都需要：

```
Authorization: Bearer <token>
```

也接受 `X-Auth-Token`、`X-Access-Token`、Cookie `t=<token>`、查询参数 `?token=<token>`。查询参数适合 `<img>` 与 WebSocket，但会进入代理日志，生产环境优先用请求头。

## 通用约定

- 请求/响应均为 UTF-8 JSON，附件上传除外。
- 每个响应带 `X-Request-Id`（Fastify 生成），排查问题时可在服务端日志中检索同一个 id。
- 成功状态码：`200` / `201`；错误使用 4xx/5xx。
- 时间字段接受毫秒时间戳、ISO 8601 或 `YYYY-MM-DD`。全天日期在服务端按本地时区 09:00 解释（除非 `remindTime` 指定）。
- 日期型任务（`dueDate` 为 `YYYY-MM-DD`）会推断 `isAllDay=true`。
- 错误响应：

```json
{
  "error": "conflict",
  "code": "conflict",
  "message": "数据已被其他设备修改",
  "details": { "currentEtag": "…", "current": { "…": "…" } }
}
```

常见错误码：`bad_request` (400)、`unauthorized` (401)、`forbidden` (403)、`not_found` (404)、`method_not_allowed` (405)、`conflict` (409)、`payload_too_large` (413)、`too_many_requests` (429)、`attachment_limit` (429)、`internal_error` (500)。

### 分页与上限

- 列表接口 `limit` 默认 1000，最大 10000。
- 检查接口默认每次最多 5000 条变更（`limit` 可调，最大 50000）。
- 请求体默认上限 10 MB，单附件 25 MB。

## 健康与版本

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET/POST | `/api/v2/health` | 公开 | `{ ok, name, version, time }` |
| GET | `/api/v2/version` | 公开 | 版本与能力列表 |

## 账号

### 注册（公开）

`POST /api/v2/user/signup`

```json
{
  "username": "alice",
  "password": "secret123",
  "email": "alice@example.com",
  "phone": "+8613800000000",
  "displayName": "Alice",
  "deviceId": "pc-1",
  "device": "Windows 11",
  "platform": "windows"
}
```

- `username` 必填，2–40 个非空白字符；`email`、`phone` 可选但全局唯一。
- 密码长度默认 6–128。
- 新用户自动创建「收集箱」清单。
- 返回：

```json
{
  "token": "…",
  "expiresAt": 1767225600000,
  "expiresIn": 2592000,
  "user": { "id": "user_…", "username": "alice", "email": "…", "displayName": "Alice", "inboxId": "inbox_…", "settings": {} },
  "userId": "user_…",
  "inboxId": "inbox_…",
  "checkPoint": 1,
  "serverTime": 1764547200000
}
```

### 登录

`POST /api/v2/user/signon`

```json
{ "username": "alice", "password": "secret123", "deviceId": "phone-1", "platform": "android" }
```

`username` 字段也接受邮箱或手机号。失败统一返回 401「用户名或密码错误」。登录/注册均有 IP 与账号维度的限流。

### 其他账号接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/user/status` | 当前用户、`inboxId`、`settings`、`checkPoint` |
| POST | `/api/v2/user/signout` | 吊销当前令牌 |
| POST | `/api/v2/user/token/refresh` | 换发新令牌并吊销旧令牌 |
| PATCH | `/api/v2/user/profile` | 修改 `displayName` / `email` / `phone` |
| POST | `/api/v2/user/password` | `{oldPassword,newPassword}`，成功后吊销全部会话并返回新令牌 |
| DELETE | `/api/v2/user/account` | `{password}`，永久删除账号与数据 |
| GET/PUT | `/api/v2/user/settings` | 读取/覆盖用户设置（以 `settings` 实体同步） |
| GET | `/api/v2/user/devices` | 设备与会话列表 |
| POST | `/api/v2/user/device` | 注册设备与推送 token：`{deviceId,platform,name,pushProvider,pushToken}` |
| DELETE | `/api/v2/user/device/:deviceId` | 删除设备记录 |
| POST | `/api/v2/user/password/reset` | 501，未配置邮件服务；用 CLI 重置 |

## 同步协议

### 增量检查

`GET /api/v3/batch/check/{point}?lastVersion=<seq>&limit=<n>`

- `{point}` 是客户端传入的同步点（如清单 id、`inbox`、`all`），服务端保留该值，但当前按用户全量变更返回。
- `lastVersion` 为客户端本地检查点；`0` 表示全量。
- 返回头 `X-Checkpoint` 同响应里的 `checkPoint`。

响应（与 TickTick `SyncBean` 形状兼容）：

```json
{
  "checkPoint": 42,
  "checkpoint": 42,
  "full": false,
  "serverTime": 1764547200000,
  "inboxId": "inbox_…",

  "syncTaskBean": {
    "add": [],
    "update": [ { "id": "t1", "title": "写周报", "etag": "…", "modifiedTime": 1764547200000 } ],
    "delete": [],
    "deletedInTrash": ["t2"],
    "deletedForever": ["t3"]
  },

  "projectProfiles": [],
  "projectGroups": [],
  "filters": [],
  "columns": [],
  "matrixProfiles": [],
  "tags": [],
  "habits": [],
  "habitRecords": [],
  "habitSections": [],
  "countdowns": [],
  "pomodoros": [],
  "templates": [],
  "comments": [],
  "activities": [],
  "settings": { "theme": "dark" },

  "trash": { "task": ["t2"], "project": ["p9"] },
  "purged": { "task": ["t3"] },
  "changes": [ { "type": "task", "op": "update", "entity": { } }, { "type": "task", "op": "trash", "id": "t2" } ],

  "syncTaskOrderBean": { "inbox_…": ["t1"] },
  "syncOrderBean": { "inbox_…": ["t1"] },
  "hasMore": false
}
```

说明：

- `full=true` 时任务放在 `syncTaskBean.add`，并返回 `syncTaskOrderBean`（按清单的任务顺序）。增量时任务放在 `update`。
- 全量数据超过 `limit` 时会分页；后续页的 `full` 为 `false`，任务可能出现在 `update`。客户端统一按 upsert 应用 `add` 与 `update` 即可。
- `checkPoint` 是服务端当前最大 `seq`；`hasMore=true` 时不要直接用它，必须使用 `nextLastVersion` 继续拉，直到 `hasMore=false`。
- 墓碑：`deletedInTrash` / `trash` 表示在回收站；`deletedForever` / `purged` 表示永久删除。
- 其他实体的数组只包含本次变化的条目；`settings` 是设置对象本身。
- `changes` 是给现代客户端的统一变更流，含 `type/op/id`，更新时附 `entity`。

### 批量写入

`POST /api/v2/batch/{type}` —— `{type}` 为默认实体类型，如 `task`、`project`、`tag`、`habitRecord`。

请求体支持三种形式：

**1. SyncTaskBean 形状**

```json
{
  "add": [ { "id": "t1", "title": "买牛奶", "projectId": "inbox_…" } ],
  "update": [ { "id": "t1", "title": "买面包", "etag": "旧etag" } ],
  "delete": ["t9"],
  "deletedInTrash": ["t8"],
  "deletedForever": ["t7"],
  "restore": ["t6"]
}
```

- `add` / `update`：
  - 带 `etag` 时做乐观锁校验；不匹配则该条报 `conflict`。
  - 不存在的 id 用 `update` 会被创建（兼容离线数据回传）。
  - 同一个批里可以混入带 `type` 的其他实体（如同时创建清单与任务）；服务端按清单→任务顺序处理。
- `delete` / `deletedInTrash`：软删除到回收站。
- `deletedForever`：永久删除（写入墓碑）。
- `restore`：从回收站恢复。

**2. 通用变更列表**

```json
{
  "changes": [
    { "type": "task", "op": "add", "id": "t1", "data": { "title": "买牛奶" } },
    { "type": "project", "op": "update", "id": "p1", "data": { "name": "工作" }, "etag": "…" },
    { "type": "task", "op": "trash", "id": "t2" }
  ]
}
```

**3. 数组**：元素按 `update` 处理（不存在则创建）。

> 注意：番茄记录等数据自身有业务字段 `type`（数字）。在通用批量或没有 URL 默认类型的场景，请用 `entityType` 指定实体类型，避免与业务字段冲突。

响应：

```json
{
  "id2etag": { "t1": "5f5b…", "p1": "8a91…" },
  "id2error": {
    "t2": { "code": "conflict", "message": "数据已被其他设备修改", "details": { "currentEtag": "…" } }
  },
  "checkPoint": 43,
  "changed": [ { "type": "task", "id": "t1", "op": "add" } ]
}
```

HTTP 状态始终为 200；实体级错误放在 `id2error`。客户端应把成功条目从本地待同步队列移除，对冲突条目拉取最新数据后合并或提示用户。

### 实体 REST

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/:type` | 列表。查询参数：`projectId`、`parentId`、`includeDeleted=1`、`sinceSeq`、`limit`、`offset`、`order=sort\|seq\|modified` |
| POST | `/api/v2/:type` | 创建，返回 201 + `ETag` 头 |
| GET | `/api/v2/:type/:id` | 单条；任务会附带 `children` 子任务 |
| PUT | `/api/v2/:type/:id` | 全量替换（未提供的字段会重置） |
| PATCH | `/api/v2/:type/:id` | 合并更新 |
| DELETE | `/api/v2/:type/:id?forever=1` | 默认进回收站；`forever=1` 永久删除 |

更新时可用 `If-Match: "<etag>"` 或请求体 `etag` 做乐观锁。

### 实体字段

服务端接受并原样保存大多数客户端字段，下面只列会参与校验/索引/提醒的字段。

**task**

| 字段 | 说明 |
| --- | --- |
| `id` | 字符串，1–128，不含空白/斜杠 |
| `projectId` | 清单 id；缺省为收集箱 |
| `parentId` | 父任务 id（子任务） |
| `title` / `content` / `desc` | 标题 / 描述 / 备注 |
| `priority` | 0–5 |
| `status` | `0` 未完成，`2` 已完成 |
| `dueDate` / `startDate` | 截止/开始时间；`YYYY-MM-DD` 视为全天 |
| `isAllDay` | 布尔；日期型 `dueDate` 自动推断 |
| `repeatFlag` | `RRULE` 字符串，支持 DAILY/WEEKLY/MONTHLY/YEARLY + INTERVAL/COUNT/UNTIL/BYDAY/BYMONTHDAY/BYMONTH |
| `repeatFirstDate` | 重复起点 |
| `reminder` | 数组，如 `["TRIGGER:-PT15M","TRIGGER:P0DT9H0M0S"]` |
| `remindTime` | 绝对提醒时间（可数组） |
| `tags` | 标签数组（字符串） |
| `completedTime` | 完成时间；`status=2` 时服务端会补 |
| `sortOrder` | 排序值 |
| `attachments` | 附件元数据数组（上传后自动追加） |
| `timeZone` / `kind` / `items` | 客户端自定义，服务端原样保存 |

**project**：`name`、`color`、`groupId`、`viewMode`（`list`/`kanban`/`timeline`）、`closed`、`sortOrder`、`kind`。收集箱不可删除。

**projectGroup**：`name`、`sortOrder`。

**tag**：`name`、`color`、`parent`、`sortOrder`。

**filter**：`name`、`rule`（字符串或 JSON）、`color`。

**column**：`name`、`projectId`、`sortOrder`。

**matrix**：`name`、`sortOrder`、`rule`。

**habit**：`name`、`icon`、`color`、`sectionId`、`type`、`goal`、`unit`、`repeatRule`、`archived`、`startDate`、`sortOrder`。

**habitRecord**：`habitId`（必填）、`checkinDate`（`YYYY-MM-DD`，必填）、`checkinTime`、`status`（默认 1，2 表示完成）、`value`、`opTime`。

**habitSection**：`name`、`sortOrder`。

**countdown**：`name`、`date`（必填）、`repeat`、`color`、`remark`、`sortOrder`。

**pomodoro**：`startTime`、`endTime`、`pauseDuration`（秒）、`tasks: [{taskId,startTime,endTime}]`（`taskId` 为 `StartPause` 的片段不计入专注时长）、`status`、`type`、`taskSid`、`note`、`projectId`。

**settings**：任意 JSON，服务端以 id=`settings` 的实体保存。

**template / comment / activity**：预留通用字段，按普通实体同步。

### 任务动作

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v2/task/:id/complete` | 完成；重复任务推进 `dueDate` 并返回 `repeated:true`、`nextDueDate` |
| POST | `/api/v2/task/:id/uncomplete` | 取消完成 |
| POST | `/api/v2/task/:id/move` | `{projectId, beforeId?, sortOrder?}` 移动任务并重排 |
| GET | `/api/v2/project/:id/order` | `{projectId, order:[taskId,…]}` |
| GET | `/api/v2/project/:id/tasks` | 清单任务与顺序；`completed=0/1` 可过滤 |
| GET | `/api/v2/task/search?q=&projectId=&includeCompleted=0` | 标题/内容搜索 |
| GET | `/api/v2/task/completed?from=&to=&projectId=` | 已完成任务 |

### 回收站

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/trash` | `{items, byType, count}` |
| POST | `/api/v2/trash/restore` | `{type,id}` 或 `{items:[{type,id}]}` 或 `{type,ids:[…]}` |
| POST | `/api/v2/trash/empty` | 全部永久删除，返回 `{count, checkPoint}` |

删除清单会级联其任务/看板列；删除任务会级联子任务；删除习惯会级联打卡记录。恢复同理。

## 附件

上传使用原始字节，不是 multipart：

```bash
curl -X POST "https://onefordone.example.com/api/v2/attachment?name=report.pdf&entityType=task&entityId=t1" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/pdf" \
  --data-binary @report.pdf
```

返回：

```json
{
  "id": "att_…",
  "fileName": "report.pdf",
  "contentType": "application/pdf",
  "size": 102400,
  "sha256": "…",
  "kind": "file",
  "entityType": "task",
  "entityId": "t1",
  "createdTime": 1764547200000,
  "url": "/api/v2/attachment/att_…"
}
```

- `kind` 可显式传 `file|image|audio`，否则按 MIME 推断。
- 关联到任务时会自动把附件元数据追加到任务的 `attachments`。
- 下载：`GET /api/v2/attachment/:id`；图片默认 `inline`，其他默认 `attachment`，`?download=1` 强制下载。
- 列表：`GET /api/v2/attachment?entityType=task&entityId=t1`。
- 删除：`DELETE /api/v2/attachment/:id`（同时从任务 `attachments` 移除）。
- 文件名会清理路径分隔符与控制字符。
- 下载响应由原始 socket 写出，单独带 `Access-Control-Allow-Origin: *` 与 `Access-Control-Expose-Headers`，跨源页面可直接 `<img src>`/`fetch`。附件 URL 需要 `?token=<token>`；查询参数可能进入代理日志，生产环境请使用 HTTPS 并限制日志访问（签名 URL 尚未实现）。

## 统计

`GET /api/v2/stats/pomodoro?from=&to=`

```json
{
  "count": 2,
  "totalSeconds": 2400,
  "totalMinutes": 40,
  "byDay": [ { "date": "2026-10-31", "seconds": 2400, "minutes": 40 } ],
  "byProject": [ { "projectId": "p1", "seconds": 2400, "minutes": 40 } ]
}
```

专注时长与客户端 `PomoService.GetFocusDurationInRange` 一致：优先累加 `tasks` 中非 `StartPause` 片段；没有 `tasks` 时用起止时间扣除 `pauseDuration`（秒），跨午夜按天拆分。

`GET /api/v2/stats/habits?from=&to=`

返回 `{ total, habitCount, byHabit:[{habitId,name,color,count,dates,streak}], byDate:[{date,count}] }`。`streak` 从今天（今天未打卡则从昨天）向前计算连续打卡天数。

`GET /api/v2/stats/overview`

返回今日任务（`active`、`completedToday`、`overdue`）、习惯（`total`、`checkedToday`）、番茄今日秒数、最近三个倒数日。

## 提醒

服务端每 30 秒扫描未来 8 天内到期的任务/倒数日，生成规则：

1. `remindTime` 存在：按绝对时间提醒（可数组）。
2. `reminder` 数组：解析 `TRIGGER:-PT15M`、`TRIGGER:PT0S`、`TRIGGER:P1DT0H0M0S`；`P0DT9H0M0S` 视为当天 9 点。
3. 都没有：在到期时间提醒。

同一提醒只发送一次（`reminder_log` 唯一键）。完成后不会提醒；删除后不会提醒。

在线客户端通过 WebSocket 收到：

```json
{
  "type": "reminder",
  "reminder": {
    "id": "task:t1:1764547200000",
    "type": "task",
    "entityId": "t1",
    "occurrence": 1764547200000,
    "title": "开会",
    "body": "记得带电脑",
    "data": { "…任务完整字段…" },
    "time": 1764547200000
  },
  "serverTime": 1764547200000
}
```

离线补拉：

`GET /api/v2/reminder/pending?since=<ms>`

返回最近 24 小时内已投递（且任务未删除）的提醒，客户端重连后先拉一次，再更新 `since`。默认 `since` 为 24 小时前。

## 团队

团队任务会同步成每个成员自己的 `task` / `project` 实体副本，因此客户端可以继续用现有同步协议读取。团队相关接口如下：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/team/list` | `{ teams: [...] }` |
| POST | `/api/v2/team/create` | `{ name, color? }` → `{ team }` |
| POST | `/api/v2/team/join` | `{ code }` → `{ team }` |
| GET | `/api/v2/team/invite/:code` | 查看邀请码对应团队（需登录，不要求已加入） |
| GET | `/api/v2/team/:id` | `{ team, members, invites }`，邀请只有管理员可见 |
| PATCH | `/api/v2/team/:id` | `{ name?, color? }`，owner/admin |
| DELETE | `/api/v2/team/:id` | 仅 owner；成员副本进入回收站 |
| GET | `/api/v2/team/:id/invites` | 有效邀请列表（owner/admin） |
| POST | `/api/v2/team/:id/invites` | `{ role?: "member"\|"admin", canManage?: 0\|1, expiresInDays?: 1-30, maxUses?: 1-200 }` |
| DELETE | `/api/v2/team/:id/invites/:code` | 撤销邀请 |
| POST | `/api/v2/team/:id/members` | `{ userId }` 或 `{ username, role?, canManage? }` |
| PATCH | `/api/v2/team/:id/members/:userId` | `{ role?, canManage? }` |
| DELETE | `/api/v2/team/:id/members/:userId` | 移出成员 |
| POST | `/api/v2/team/:id/leave` | 成员退出（owner 需先转让或删除团队） |
| POST | `/api/v2/team/:id/transfer` | `{ userId }`，仅 owner |

角色与权限：

- `owner`：创建者，可删除团队、转让团队、设置管理员。
- `admin`：可改团队名/颜色、邀请/移除普通成员、管理任务。
- `member`：默认只能查看和完成团队任务；`can_manage=1` 后可以新建/编辑/删除团队任务。
- 团队清单副本的字段：`teamId`、`teamRole`、`teamCanManage`、`teamOwnerId`、`teamMemberCount`、`teamIsOwner`。
- 团队任务副本额外带 `teamId`、`teamName`；普通成员修改非完成字段会返回 `403 forbidden`，客户端应回滚到服务端版本。
- 个人回收站的「清空回收站」会跳过仍有效团队中的副本；团队删除或成员移除后副本才可被正常清理。

## AI 助手

### 用户接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/ai/status` | `{ configured, providers, models }`，不返回 Key |
| POST | `/api/v2/ai/chat` | `{ message, history?, tzOffset? }` |
| GET | `/api/v2/ai/proposals/:id` | 查看待确认操作 |
| POST | `/api/v2/ai/proposals/:id/execute` | 确认执行（单事务，15 分钟有效） |
| POST | `/api/v2/ai/proposals/:id/cancel` | 取消 |

`/api/v2/ai/chat` 返回：

```json
{
  "reply": "已经准备好了，请确认。",
  "provider": { "id": "aip_…", "name": "主节点", "model": "deepseek-flash" },
  "proposal": {
    "id": "aipr_…",
    "status": "pending",
    "summary": "创建任务「写周报」 · 2026-11-03 10:00",
    "actions": [
      { "id": "act_…", "kind": "create_task", "entityType": "task", "data": { "title": "写周报", "dueDate": "2026-11-03", "dueTime": "10:00" }, "summary": "…" }
    ],
    "expiresAt": 1764547200000
  }
}
```

- 没有配置 Provider 时仍返回 200，`proposal=null`，`reply` 提示管理员去配置。
- 所有写操作只生成 proposal；客户端必须展示确认卡片，用户确认后才调用 execute。
- execute 会重新校验任务/团队权限；已执行再次调用返回 `409`，过期返回 `400`。
- 多 Provider 按 `priority` 升序故障转移；全部失败时返回 `error: "ai_unavailable"` 和可读的 `reply`。
- 429 被归一化为「请求过于频繁，服务商限流」，不会把上游英文错误直接抛给用户。

### 管理后台接口

需要 `X-Admin-Token`：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/ai/providers` | 列表（`keyMask` 掩码，绝不返回明文 Key） |
| POST | `/api/admin/ai/providers` | `{ name, baseUrl, apiKey, model, priority?, enabled? }` |
| PATCH | `/api/admin/ai/providers/:id` | 修改；`apiKey` 为空表示保留原 Key |
| DELETE | `/api/admin/ai/providers/:id` | 删除 |
| POST | `/api/admin/ai/providers/:id/test` | 发送一次最小对话，返回 `latencyMs` / `reply` |

上游使用 OpenAI 兼容 `POST {baseUrl}/chat/completions`，请求中带 `tools` / `tool_choice: "auto"`、`temperature: 0.2`、`max_tokens: 1200`（可用 `AI_MAX_TOKENS` 调整）。API Key 以 AES-256-GCM 加密存储；主密钥来自 `AI_SECRET_KEY` 或自动生成的 `DATA_DIR/secret.key`（0600）。

## 管理后台

需在服务端设置 `ADMIN_TOKEN`；为空时本节所有路径返回 404。管理接口不走用户 Bearer 令牌，而是：

```
X-Admin-Token: <ADMIN_TOKEN>
```

也接受 `?token=<ADMIN_TOKEN>`，便于 curl/脚本。单令牌模式，没有管理员角色表。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin` | 管理后台单页（HTML，无构建依赖） |
| GET | `/api/admin/config` | 公开：`{ enabled, version, allowSignup }` |
| GET | `/api/admin/overview` | 用户/会话/在线 WS/实体分布/附件/数据库大小 |
| GET | `/api/admin/users?q=&limit=&offset=` | 搜索用户名/邮箱/显示名，分页 |
| GET | `/api/admin/users/:id` | 用户详情、有效会话、设备、实体计数 |
| POST | `/api/admin/users` | 建号：`{ username, password, email?, phone?, displayName?, pro?, disabled? }` |
| PATCH | `/api/admin/users/:id` | 改资料/密码/`pro`/`disabled`；禁用会吊销全部令牌 |
| POST | `/api/admin/users/:id/revoke` | 吊销该用户全部令牌 |
| DELETE | `/api/admin/users/:id` | 删除用户、实体与附件文件 |

错误码与普通接口一致：未带/带错令牌为 401，用户不存在为 404。管理后台页面每 30 秒自动刷新概览与用户列表。

## WebSocket

连接：

```
wss://onefordone.example.com/pc?token=<token>&deviceId=<device-id>
```

也接受 `/ws`、`/api/v3/ws`。必须带有效令牌；无令牌返回 401。

服务端消息：

```json
{ "type": "hello", "userId": "user_…", "checkPoint": 42, "serverTime": 1764547200000 }
{ "type": "sync", "checkPoint": 43, "changes": [{ "type": "task", "id": "t1", "op": "update" }], "truncated": false, "serverTime": 1764547200000 }
{ "type": "reminder", "reminder": { }, "serverTime": 1764547200000 }
{ "type": "pong", "serverTime": 1764547200000 }
{ "type": "error", "code": "…", "message": "…" }
```

客户端消息：

```json
{ "type": "ping" }
{ "type": "check", "lastVersion": 42, "limit": 5000 }
{ "type": "subscribe" }
```

`check` 会直接返回 `{type:"check", data:<与 batch/check 相同>}`，适合无法发 HTTP 的轻客户端。连接建立后先比较 `hello.checkPoint` 与本地检查点；收到 `sync` 后按 `checkPoint` 调一次增量接口。服务端每 30 秒发 ping 帧，浏览器会自动回 pong；自研客户端需要回 pong 帧，否则会被断开。

## 客户端同步伪代码

```text
login
  → 保存 token、userId、inboxId
  → GET /api/v3/batch/check/all?lastVersion=0
  → 全量落库，保存 checkPoint
  → connect wss://…/pc?token=…

本地修改
  → 立即更新 UI 与本地存储
  → 500ms 防抖后 POST /api/v2/batch
  → 成功条目出队；conflict 条目拉最新后合并
  → 用响应 checkPoint 更新本地检查点（若没有并发）

收到 sync
  → GET /api/v3/batch/check/all?lastVersion=<本地检查点>
  → 应用 changes / 各实体数组 / 墓碑
  → 若 hasMore，用 nextLastVersion 继续
  → 本地检查点 = checkPoint

重连
  → hello.checkPoint 与本地比较
  → 拉增量
  → GET /api/v2/reminder/pending?since=<上次时间>
```

## curl 速查

```bash
# 注册
curl -s -X POST http://127.0.0.1:8787/api/v2/user/signup \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice","password":"secret123"}'

# 全量检查
curl -s "http://127.0.0.1:8787/api/v3/batch/check/all?lastVersion=0" \
  -H "Authorization: Bearer $TOKEN"

# 批量创建任务
curl -s -X POST http://127.0.0.1:8787/api/v2/batch/task \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"add":[{"id":"t1","title":"买牛奶","dueDate":"2026-11-01"}]}'

# 今日番茄统计
curl -s "http://127.0.0.1:8787/api/v2/stats/pomodoro?from=2026-10-31&to=2026-10-31" \
  -H "Authorization: Bearer $TOKEN"
```
