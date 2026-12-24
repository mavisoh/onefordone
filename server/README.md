# onefordone-server

OneForDone — 自托管任务清单的独立后端。面向多用户、多端（Windows / macOS / Linux / Android / iOS / Web）的账号与同步服务。HTTP 使用 **Fastify 5**，实时通道使用成熟的 **`ws`**，数据库使用 Node.js 24 内置的 **`node:sqlite`**（WAL），默认单机部署、模块化单体，后续可平滑替换为 Postgres/Redis。

> 当前状态：后端核心、团队协作、AI 助手与 Windows 客户端已联调完成，**44 项自动化测试全部通过**。桌面端通过 `web/js/cloud.js` 登录、增量同步、WebSocket 实时更新与提醒、附件上传下载；未登录时仍可纯离线使用。

## 已实现能力

| 模块 | 内容 |
| --- | --- |
| 账号 | 注册、登录（用户名/邮箱/手机号）、退出、令牌刷新、资料修改、改密、注销账号；scrypt 密码哈希、登录限流、多设备会话 |
| 同步 | 每用户单调检查点、实体 `etag` 乐观锁、批量写入、增量拉取、分页、软删除/回收站/恢复/永久删除 |
| 数据 | 任务（子任务、标签、优先级、附件、重复规则）、清单、清单分组、标签、过滤器、看板列、四象限、习惯/打卡记录/习惯分组、倒数日、番茄记录、模板、评论/动态（预留）、用户设置 |
| 实时 | `/pc` WebSocket 推送同步变更与到期提醒；心跳、鉴权、离线补拉 |
| 提醒 | 30 秒调度，支持 `remindTime` 绝对提醒、`TRIGGER:-PT15M` 等偏移、全天任务 9 点默认提醒；写提醒日志供离线拉取 |
| 附件 | 原始字节上传、鉴权下载、任务附件关联、文件名清理、每日数量限制 |
| 统计 | 番茄专注时长（含暂停与分段）、习惯打卡/连续天数、今日概览 |
| 团队 | 创建团队、邀请码加入、按用户名直接添加、owner/admin/成员角色、`can_manage` 任务权限、团队任务扇出到所有成员、成员退出/移除、转让创建者、删除团队 |
| AI 助手 | OpenAI 兼容 `/chat/completions`；读工具直接执行，写操作先存为 proposal、用户确认后执行；多 Provider 按优先级故障转移；API Key AES-256-GCM 加密存储 |
| 运维 | CLI 管理账号、管理后台（用户/会话/实体/附件概览，建号、改资料、重置密码、禁用、删除；AI Provider 管理）、SQLite WAL、自动清理过期令牌、健康检查 |

暂未实现（路线图见文末）：指派、评论协作、OAuth 登录、APNs/FCM 推送、邮件找回密码、支付/会员、完整重复任务历史。

## 快速开始

要求 **Node.js >= 24**（`node:sqlite` 从 24 起可用）。

```bash
cd server
npm install               # Fastify / ws 等少量依赖
cp .env.example .env      # 可选，按需修改
npm start
```

生产环境用 `npm ci --omit=dev` 安装。默认监听 `0.0.0.0:8787`，数据写入 `server/data/`：

```
data/
  onefordone.db          SQLite（WAL 模式）
  attachments/     <userId>/<attachmentId>
```

健康检查：

```bash
curl http://127.0.0.1:8787/api/v2/health
```

注册并拿到令牌：

```bash
curl -X POST http://127.0.0.1:8787/api/v2/user/signup \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"your-password","email":"alice@example.com","deviceId":"pc-1","platform":"windows"}'
```

响应里的 `token` 用于后续所有请求：

```
Authorization: Bearer <token>
```

也可以使用 `X-Auth-Token`、`t` Cookie 或 `?token=`（附件下载、WebSocket 用查询参数较方便，但注意 URL 日志泄露风险）。

## 技术选型与容量

这是一个面向小企业/团队起步阶段的选择，不是“最终形态”：

- **Fastify 5**：成熟的路由、请求生命周期、Pino 结构化日志、CORS/Helmet 插件、请求体限制和错误处理；比手写 HTTP 层更容易审计和长期维护。
- **`ws`**：RFC 6455 由成熟库负责，服务端只保留自己的消息协议（sync/reminder/check）。
- **SQLite WAL + 单进程**：部署只需要一个 Node 运行时和一个数据目录，适合一台 VPS/一台 Windows 主机；没有数据库运维、连接池和分库分表成本。读多写少的任务同步场景足够，写入会在 WAL 中串行化。
- **何时换 Postgres/Redis**：当需要多实例水平扩容、清单共享/团队协作、跨实例 WebSocket 广播，或单日写入量把 SQLite 写锁压满时。现有 `entities` 表、API 契约和测试可以平移到 Postgres；WebSocket 广播改为 Redis Pub/Sub，提醒调度加分布式锁/单实例执行。换数据库不影响客户端，详见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。
- 单机可承载的并发没有做过度承诺；请按自己的数据量和压测结果决定扩容时间点。

## 配置

所有配置都能用环境变量覆盖，见 [`.env.example`](./.env.example)。`npm start` 会自动加载 `.env`（`--env-file-if-exists`）。

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` / `PORT` | `0.0.0.0` / `8787` | 监听地址 |
| `DATA_DIR` | `server/data` | 数据目录 |
| `ALLOW_SIGNUP` | `true` | 关闭后仅管理员可建号 |
| `ADMIN_TOKEN` | 空 | 设置后启用 `/admin` 与 `/api/admin/*`；为空时管理后台整体 404 |
| `TOKEN_TTL_DAYS` | `30` | 登录令牌有效期 |
| `CORS_ORIGIN` | `*` | Web 客户端建议填具体域名 |
| `TRUST_PROXY` | `false` | 反向代理后开启以读取真实 IP |
| `MAX_BODY_BYTES` | 10 MB | JSON 请求体上限 |
| `ATTACHMENT_MAX_BYTES` | 25 MB | 单附件上限 |
| `ATTACHMENT_DAILY_LIMIT` | 1000 | 每用户每日附件数 |
| `REMINDER_*` | 30s / 10min / 8d | 调度间隔、补发窗口、提前提醒扫描范围 |
| `TRASH_RETENTION_DAYS` | 30 | 预留，当前不自动清理墓碑以保证离线端同步 |
| `LOG_LEVEL` | `info` | `error` / `warn` / `info` / `debug` |
| `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | SenseNova / 空 / `deepseek-flash` | 首次启动且数据库无 Provider 时用于引导创建；之后在管理后台维护 |
| `AI_PROVIDER_NAME` | `默认 AI` | 引导 Provider 的显示名 |
| `AI_TIMEOUT_MS` | `60000` | 单次上游 AI 请求超时 |
| `AI_MAX_ACTIONS` | `12` | 一次对话最多提议多少个写操作 |
| `AI_MAX_TOKENS` | `1200` | 上游单次回复的 `max_tokens`；低配额账号可再调小 |
| `AI_SECRET_KEY` | 空 | Provider API Key 的 AES-256-GCM 主密钥；为空时自动生成 `DATA_DIR/secret.key`（0600） |

## 同步模型（摘要）

完整协议见 [API.md](./API.md)。

- 每个用户有一个单调递增的 `seq`，任何实体变更都会分配新 `seq`。
- 每个实体带 `etag`。更新时带上读到的 `etag`，若服务端已变化会返回该条目的 `conflict` 错误，不覆盖其他人的修改。
- 增量拉取：`GET /api/v3/batch/check/{point}?lastVersion=<seq>`。`lastVersion=0` 返回全量；之后只返回 `seq > lastVersion` 的变更和墓碑。
- 响应里的 `checkPoint` 是服务端当前检查点；若 `hasMore=true`，客户端应使用 `nextLastVersion` 继续拉取，直到 `hasMore=false`，再把自己的本地检查点设为 `checkPoint`。
- 批量写：`POST /api/v2/batch/{type}`，请求体兼容 `{ add, update, delete, deletedInTrash, deletedForever, restore }`；也可以直接传数组或 `{ changes: [{ type, op, id, data, etag }] }`。逐条返回 `id2etag` / `id2error`，单个实体失败不会回滚其他实体。
- `delete` / `deletedInTrash` → 回收站；`deletedForever` → 永久删除墓碑；`restore` → 恢复。
- WebSocket：`wss://host/pc?token=<token>&deviceId=<id>`，收到 `sync` 后按 `checkPoint` 拉增量。断线重连后先 `check`，再拉 `/api/v2/reminder/pending` 补提醒。

### 实体类型

`task`、`project`、`projectGroup`、`tag`、`filter`、`column`、`matrix`、`habit`、`habitRecord`、`habitSection`、`countdown`、`pomodoro`、`template`、`comment`、`activity`、`settings`。

类型在 URL 中可用别名（如 `projectgroups`、`habit-record`），服务端会归一化。

## 团队（共享清单）

团队采用「团队级权威数据 + 成员空间副本」：

- 团队在 `teams` / `team_members` / `team_invites` / `team_tasks` 中保存权威数据。
- 每个成员自己的 `entities` 里有一份团队清单副本（`project.teamId`）和每条团队任务的副本；现有按用户 `seq`、`etag`、检查点和提醒逻辑无需改动。
- 任何团队任务写入都会 fanout 到所有成员副本；普通成员只能改完成状态，owner/admin 或 `can_manage=1` 的成员可以新建、编辑、删除。
- 团队成员不能被个人回收站的「清空回收站」误删；`trashGuard` 会跳过仍有效的团队副本。
- 客户端通用 `/api/v2/batch` 与 REST `/api/v2/task/:id`、`complete`、`uncomplete`、`DELETE` 都会经过 TeamService，避免绕过权限直接修改副本。

主要接口：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v2/team/list` | 当前用户加入的团队 |
| POST | `/api/v2/team/create` | 创建团队（自动创建团队清单） |
| POST | `/api/v2/team/join` | 用邀请码加入 |
| GET | `/api/v2/team/invite/:code` | 查看邀请码对应团队（不要求已加入） |
| GET/PATCH/DELETE | `/api/v2/team/:id` | 详情（成员/邀请）、改名/改色、删除（仅 owner） |
| GET/POST | `/api/v2/team/:id/invites` | 邀请列表 / 生成邀请码 |
| DELETE | `/api/v2/team/:id/invites/:code` | 撤销邀请 |
| POST | `/api/v2/team/:id/members` | 按 `userId` 或 `username` 添加成员 |
| PATCH/DELETE | `/api/v2/team/:id/members/:userId` | 改角色 / `canManage` / 移出 |
| POST | `/api/v2/team/:id/leave` | 退出团队 |
| POST | `/api/v2/team/:id/transfer` | 转让创建者 |

## AI 助手

- 上游按 OpenAI 兼容协议调用 `POST {baseUrl}/chat/completions`，支持工具调用。
- 读工具：`get_overview`、`list_projects`、`search_tasks`、`get_agenda`、`list_habits`、`list_countdowns`、`list_teams`。
- 写工具（只生成 proposal）：`create_task`、`update_task`、`delete_task`、`complete_task`、`create_project`、`create_habit`、`create_countdown`。
- proposal 默认 15 分钟有效；执行在单个事务中完成，每个 action 都会重新校验账号/团队权限。
- 多个 Provider 按 `priority` 升序尝试，失败自动切换；所有 Key 只以 `enc:v1:…` 形式入库，管理后台只返回掩码。
- 用户接口：`POST /api/v2/ai/chat`、`GET /api/v2/ai/status`、`GET /api/v2/ai/proposals/:id`、`POST /api/v2/ai/proposals/:id/execute|cancel`。
- 管理后台接口：`GET/POST /api/admin/ai/providers`、`PATCH/DELETE /api/admin/ai/providers/:id`、`POST /api/admin/ai/providers/:id/test`。

## 其他接口

- REST CRUD：`GET/POST /api/v2/:type`、`GET/PUT/PATCH/DELETE /api/v2/:type/:id`。`PUT` 全量替换，`PATCH` 合并。
- 任务动作：`POST /api/v2/task/:id/complete`（重复任务会推进 `dueDate`）、`/uncomplete`、`/move`。
- 检索：`GET /api/v2/task/search?q=`、`GET /api/v2/task/completed?from=&to=`。
- 回收站：`GET /api/v2/trash`、`POST /api/v2/trash/restore`、`POST /api/v2/trash/empty`。
- 附件：`POST /api/v2/attachment?name=&entityType=&entityId=`（请求体为文件原始字节，`Content-Type` 填文件类型）、`GET /api/v2/attachment/:id`、`DELETE /api/v2/attachment/:id`。
- 统计：`GET /api/v2/stats/overview|pomodoro|habits`。
- 设置：`GET/PUT /api/v2/user/settings`。
- 设备：`GET /api/v2/user/devices`、`POST /api/v2/user/device`、`DELETE /api/v2/user/device/:deviceId`。

## 运维

### 管理后台

设置 `ADMIN_TOKEN` 后重启服务，浏览器打开 `http://127.0.0.1:8787/admin`：

```bash
ADMIN_TOKEN='换成一串随机长令牌' npm start
```

- 概览：用户数、7 日新增、有效会话、在线 WebSocket、实体分布、附件占用、数据库大小
- 用户管理：搜索、创建、编辑资料、重置密码、启用/禁用（禁用会吊销全部令牌）、删除（连同数据与附件）
- 使用单一管理员令牌，不引入用户角色表；适合小企业/单机部署。生产环境请经 HTTPS 暴露，并只把令牌交给运维人员
- 未配置 `ADMIN_TOKEN` 时，`/admin` 与所有 `/api/admin/*` 均返回 404，不会留下可探测入口

接口明细见 [API.md](./API.md#管理后台)。

### 账号管理 CLI

```bash
npm run cli -- list-users
npm run cli -- create-user alice 'your-password' alice@example.com
npm run cli -- reset-password alice 'new-password'
npm run cli -- delete-user alice --yes
npm run cli -- stats
```

### 备份

SQLite 使用 WAL。最稳妥的方式：

```bash
sqlite3 data/onefordone.db ".backup 'backup/onefordone-$(date +%F).db'"
```

或停止服务后复制 `data/onefordone.db`、`onefordone.db-wal`、`onefordone.db-shm` 三个文件。附件目录单独备份。

### 反向代理（Nginx）

```nginx
server {
  listen 443 ssl http2;
  server_name onefordone.example.com;
  client_max_body_size 30m;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
  }

  location /pc {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
  }
}
```

生产环境请使用 HTTPS/WSS，并把 `CORS_ORIGIN` 限定为真实前端源。

### systemd（Linux）

```ini
[Unit]
Description=onefordone-server
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/onefordone/server
Environment=NODE_ENV=production
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning --env-file-if-exists=.env src/index.mjs
Restart=always
RestartSec=3
User=onefordone

[Install]
WantedBy=multi-user.target
```

Windows 可用计划任务、NSSM 或 `sc.exe` 注册为服务；SQLite 数据目录不要放在只读位置。

### 安全说明

- 密码使用异步 `scrypt`（N=16384）存储，不阻塞事件循环；令牌只保存 SHA-256 哈希。
- 登录/注册有限流；如需更强防护，建议在反向代理层再加限流。
- 尚无邮件服务，忘记密码由管理员用 CLI 或管理后台重置。
- 管理后台是单令牌模式：令牌即最高权限，请用长随机值、HTTPS 和独立运维网络；不要把 `ADMIN_TOKEN` 写进客户端或公开仓库。
- 关闭注册：`ALLOW_SIGNUP=false`。
- 永久删除保留墓碑（不物理清理），避免离线设备把已删除数据又同步回来。若需要 GDPR 式彻底清理，可后续增加管理员清理任务。

## 测试

```bash
npm test
```

覆盖注册/登录/限流、etag 冲突、增量与分页、回收站与级联、多用户隔离、习惯/番茄统计、提醒调度、WebSocket 推送、附件上传下载与权限、管理后台鉴权与用户操作、团队权限与扇出、AI 提案确认/故障转移/团队任务。当前 **44 项全部通过**。

## 目录结构

```
server/
  src/
    index.mjs        启动入口
    server.mjs       组装数据库、路由、WS、调度器
    fastify.mjs      Fastify 实例、鉴权钩子、错误/404、CORS/Helmet
    http.mjs         路由表与请求体读取辅助
    config.mjs       环境变量配置
    db.mjs           SQLite 表结构与事务
    auth.mjs         密码/令牌/鉴权
    entities.mjs     实体规范化、批量写、检查点、回收站
    repeat.mjs       RFC 5545 子集（重复任务）
    reminders.mjs    提醒调度
    ws.mjs           ws WebSocket 服务与广播
    cli.mjs          运维 CLI
    admin.html       管理后台单页（无构建依赖）
    routes/          auth / sync / data / stats / attachments / admin
  test/              node:test 自动化测试（含 admin.test.mjs）
  API.md             完整接口与同步协议
  ARCHITECTURE.md    技术选型、容量与 Postgres/Redis 迁移路线
```

## 客户端接入

Windows 客户端已经接入，入口是 [`web/js/cloud.js`](../web/js/cloud.js)：

- **登录/注册**：登录弹窗可填写服务器地址，默认 `http://127.0.0.1:8787`；令牌与设备 id 存在 `localStorage`（`onefordone.cloud.v1` / `onefordone.device.v1`，旧版 `dida.*` 键自动迁移），退出后本机数据保留。
- **首次同步**：拉全量快照。云端为空则上传本机；两边都有数据时弹窗选择「使用云端 / 合并两边 / 上传本机」，默认关闭弹窗等同使用云端。合并时同一 id 以云端为准，本机独有实体补传。
- **日常同步**：本地先写 `localStorage['onefordone.app.v3']`（旧版 `dida.app.v3` 自动迁移），700ms 防抖推送；服务端 WebSocket 的 `sync` 触发增量拉取；前台每 45 秒兜底拉取，断线指数退避重连。
- **冲突**：实体携带 `etag`，冲突时拉取云端当前版本并提示「已采用最新云端版本」。
- **映射**：project / projectGroup / task / habit / habitSection / countdown / filter / template / matrix / pomodoro 一一映射；`settings` 作为单个实体，额外携带标签、日历元数据、归档/隐藏日历、当前矩阵视图。
- **附件**：原始字节上传，任务只保存服务端 id 与元数据；图片用 `?token=` 的附件 URL 显示，本机 `data:` 缓存会保留以支持离线查看。
- **提醒**：服务端通过 WebSocket 推送到期提醒；客户端收到后写入 `remindersFired`，避免本机 15 秒轮询重复弹出。
- **离线**：断网时只写本地并提示「当前离线」，恢复后自动补推；401 会清掉登录态但保留本地数据，重新登录即可。

已知边界：

- 日历订阅的 `events` 只保存在本机，云端只同步日历元数据；桌面端习惯打卡嵌在 `habit` 实体内，服务端 `habitRecord` 统计接口不会被桌面端写入。
- 桌面端附件受 `localStorage` 限制，单文件上限 1.5 MB；服务端可接收 25 MB，后续可改为直接上传大文件。
- 桌面小组件与主窗口共享同一份 localStorage，但只有主窗口运行云同步。
- 目前没有按账号隔离的本地快照；退出登录后本地数据保留，下次登录会再次进入「云端/本机/合并」选择。
- `settings` 是整块 last-write-wins；多设备同时改不同设置项时以最后一次推送为准。

本地后端 `http://127.0.0.1:8787` 在 WebView2 中可直接访问。部署到其他机器时请使用 **HTTPS/WSS**：桌面页面源是 `https://app.onefordone.local`，远端明文 HTTP/WS 可能被混合内容策略拦截。反向代理配置见上文 Nginx 示例。

## 路线图

- P2：指派、评论、活动流、团队任务重复规则
- P3：模板市场、导入导出（CSV/ICS/TickTick 备份）、团队工作区/多团队分组
- P4：OAuth、APNs/FCM 推送、邮件找回密码、Webhook、审计日志
- 长期：完整重复任务历史、会员/支付、AI 流式回复与更多账号级工具

新增推送通道时，在 `src/reminders.mjs` 的 `onDeliver(userId, reminder)` 钩子里接入即可，WS 与离线日志已经就绪。
