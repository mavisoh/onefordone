<div align="center">

![OneForDone — 自托管任务清单](docs/hero.png)

# OneForDone — 自托管任务清单

*One for done, all in one.*

**任务 · 清单 · 日历 · 习惯 · 专注，一个应用全部搞定 —— 数据在你自己的服务器上。**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24-339933.svg)](https://nodejs.org)
[![Docker](https://img.shields.io/badge/Docker-compose-2496ED.svg)](docker-compose.yml)
[![Platforms](https://img.shields.io/badge/Web%20%7C%20Windows%20%7C%20Android-supported-success.svg)](#三端说明)

[English](README.en.md)

</div>

OneForDone 是一个可以完全自托管的任务管理应用：Web 前端、Windows 桌面壳、
Android 客户端共用同一个 Node.js 后端，账号、多端增量同步、团队共享
清单、习惯打卡、番茄专注、倒数日、提醒与 AI 助手都在你自己的机器上跑。
不登录也能纯离线用，登录后自动多端同步。

## ✨ 亮点

| 🔒 自托管，数据自有 | 📱 多端同步 | 🧩 一个应用全搞定 |
| --- | --- | --- |
| 跑在你自己的服务器上，账号与数据不经第三方，备份就是备份一个数据卷 | Web / Android / Windows 三端共用同一后端，增量同步 + 实时推送，离线可用、断线自动补拉 | 任务与清单、日历（农历 / 节气 / 节假日）、习惯打卡、番茄专注、四象限、倒数日 |

| 📥 轻松迁移 | 🐳 Docker 一键部署 | 👥 团队共享 |
| --- | --- | --- |
| 支持导入 TickTick / Todoist / Microsoft To Do 的备份，也可导出 CSV / Markdown | `docker compose up -d` 一条命令起服务端 + Web 前端 | 共享清单、邀请码、owner / admin / 成员角色与任务权限 |

![任务清单](docs/screenshots/tasks.png)

![日历](docs/screenshots/calendar.png)

| 习惯 | 专注 | 深色模式 |
| --- | --- | --- |
| ![习惯](docs/screenshots/habits.png) | ![专注](docs/screenshots/focus.png) | ![深色模式](docs/screenshots/tasks-dark.png) |

> 以上为真实 Web 界面截图（内置演示数据）。

## 功能

- **任务与清单**：子任务、标签、优先级、附件、重复规则、自然语言快速添加
  （“明天下午3点开会”）、四象限、看板、过滤器、回收站
- **日历**：月/周/日/议程视图，农历、节气与法定节假日/调休
- **习惯**：打卡、连续天数、统计卡、打卡日志与评分
- **专注**：番茄钟、白噪音、专注统计
- **倒数日**、模板、评论/动态
- **多端同步**：每用户单调检查点 + `etag` 乐观锁的增量同步，
  WebSocket 实时推送变更与到期提醒，离线可用、断线自动补拉
- **团队协作**：共享清单、邀请码、owner/admin/成员角色与任务权限
- **AI 助手**（可选）：OpenAI 兼容接口，读操作直接执行、写操作先出
  proposal 由你确认；多 Provider 故障转移，API Key 加密存储
- **导入**：支持导入 TickTick / Todoist / Microsoft To Do 等格式的备份，
  以及 CSV / Markdown 导出
- **管理后台**：用户/会话/实体概览、建号、重置密码、AI Provider 管理
  （设置 `ADMIN_TOKEN` 后启用，见下）

## Docker 部署（一键）

```bash
git clone https://github.com/mavisoh/onefordone.git
cd onefordone
cp .env.example .env        # 改 ADMIN_TOKEN 等，见下方警告
docker compose up -d
```

- Web 界面：<http://localhost:8080>（登录页把服务器地址填
  `http://localhost:8787`，或你的域名）
- API 服务端：<http://localhost:8787>，健康检查
  `curl http://127.0.0.1:8787/api/v2/health`
- 数据在 Docker 卷 `onefordone-data`（SQLite + 附件），备份就是备份这个卷

> ⚠️ **公网部署警告**：默认 `ALLOW_SIGNUP=true`（任何人可注册）+
> `CORS_ORIGIN=*`（任意跨域），只适合本地/内网试用。放到公网前请务必：
>
> 1. 先注册好自己的账号，然后在 `.env` 里把 `ALLOW_SIGNUP=false`
> 2. 把 `CORS_ORIGIN` 改成你的 Web 域名，如 `https://onefordone.example.com`
> 3. 设置强随机 `ADMIN_TOKEN`（`openssl rand -hex 32`），管理后台只经 HTTPS 访问
> 4. 前面加一层 HTTPS 反向代理（Nginx/Caddy 示例见 [server/README.md](server/README.md)）

不用 Docker 也可以：服务端要求 Node.js ≥ 24（用内置 `node:sqlite`），
`cd server && npm ci --omit=dev && npm start`；Web 前端是纯静态文件，
任意静态服务器指向 `web/` 即可。配置项全表见 [.env.example](.env.example)
与 [server/README.md](server/README.md)，接口见 [server/API.md](server/API.md)。

## 三端说明

| 端 | 目录 | 说明 |
| --- | --- | --- |
| Web | [`web/`](web/) | 纯静态前端，无构建步骤；离线可用，登录后与服务端同步 |
| Windows | [`app/`](app/) | .NET Framework + WebView2 原生壳（托盘/快捷键/小部件）。构建需自备 WebView2 SDK DLL，见 [app/README.md](app/README.md) |
| Android | [`android/`](android/) | Kotlin + Jetpack Compose 原生客户端，含桌面小部件与提醒。`./gradlew assembleRelease` 构建；签名配置放 `android/signing/`（不进仓库） |
| 服务端 | [`server/`](server/) | Fastify 5 + `ws` + SQLite（WAL），单进程单机部署，44 项自动化测试 |

预编译的 APK / Windows 包请到仓库的 **Releases** 页面下载（构建产物不进仓库）。

## 目录结构

```
web/       Web 前端（静态，无构建）
server/    Node.js 后端（API / 同步 / 团队 / AI / 管理后台）
app/       Windows 桌面壳（WebView2）
android/   Android 客户端（Kotlin / Compose）
docs/      宣传图与示意图
tools/     图标生成脚本与映射表
Dockerfile / docker-compose.yml   一键自托管
```

## 非官方声明

OneForDone 是一个独立的开源项目，**与滴答清单 / TickTick 及其开发商没有任何关联**，
不是其官方产品，也未获得其授权或背书。文中提及 TickTick / Todoist /
Microsoft To Do 仅为说明备份导入的兼容性（指称性使用）。
“滴答清单”“TickTick”及相关名称是其各自权利人的商标。

## License

[AGPL-3.0](LICENSE) © Logan。简单说：可以自由使用、修改与自托管；
但如果你把修改版作为网络服务提供给他人，必须同样以 AGPL 开源你的修改。
第三方组件（Lucide 图标、Inter 字体、节假日数据等）见
[LICENSE-third-party.md](LICENSE-third-party.md)。
