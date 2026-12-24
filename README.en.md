<div align="center">

![OneForDone — self-hosted task list](docs/hero.png)

# OneForDone — Self-Hosted Task List

*One for done, all in one.*

**Tasks · Lists · Calendar · Habits · Focus — all in one app, on your own server.**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24-339933.svg)](https://nodejs.org)
[![Docker](https://img.shields.io/badge/Docker-compose-2496ED.svg)](docker-compose.yml)
[![Platforms](https://img.shields.io/badge/Web%20%7C%20Windows%20%7C%20Android-supported-success.svg)](#clients)

[中文](README.md)

</div>

OneForDone is a fully self-hostable task manager: a web front end, a Windows
desktop shell, and a native Android client share one Node.js backend.
Accounts, multi-device incremental sync, shared team lists, habit
tracking, Pomodoro focus, countdowns, reminders, and an optional AI
assistant all run on your own machine. It also works fully offline
without an account; sign in and everything syncs.

## ✨ Highlights

| 🔒 Self-hosted, your data | 📱 Multi-device sync | 🧩 Everything in one app |
| --- | --- | --- |
| Runs on your own server — accounts and data never touch a third party; backing up is backing up one volume | Web / Android / Windows share one backend, with incremental sync and real-time push; offline-first with automatic catch-up | Tasks & lists, calendar (Chinese lunar calendar, solar terms, holidays), habit tracking, Pomodoro focus, Eisenhower matrix, countdowns |

| 📥 Easy migration | 🐳 One-command Docker deploy | 👥 Team sharing |
| --- | --- | --- |
| Import backups from TickTick / Todoist / Microsoft To Do; export to CSV / Markdown | `docker compose up -d` brings up the server and web front end | Shared lists, invite codes, owner / admin / member roles with task permissions |

![Tasks](docs/screenshots/tasks.png)

![Calendar](docs/screenshots/calendar.png)

| Habits | Focus | Dark mode |
| --- | --- | --- |
| ![Habits](docs/screenshots/habits.png) | ![Focus](docs/screenshots/focus.png) | ![Dark mode](docs/screenshots/tasks-dark.png) |

> Real web UI screenshots with built-in demo data.

## Features

- **Tasks & lists**: subtasks, tags, priorities, attachments, recurrence
  rules, natural-language quick add, Eisenhower matrix, Kanban boards,
  filters, trash
- **Calendar**: month/week/day/agenda views, Chinese lunar calendar,
  solar terms, statutory holidays
- **Habits**: check-ins, streaks, statistics, logs with scores
- **Focus**: Pomodoro timer, ambient sounds, focus statistics
- **Countdowns**, templates, comments/activity
- **Multi-device sync**: per-user monotonic checkpoint + `etag`
  optimistic locking, WebSocket push for changes and reminders,
  offline-first with automatic catch-up
- **Teams**: shared lists, invite codes, owner/admin/member roles
- **AI assistant** (optional): any OpenAI-compatible endpoint; reads run
  directly, writes become proposals you confirm; multi-provider failover,
  API keys stored encrypted
- **Import**: backups from TickTick / Todoist / Microsoft To Do, plus
  CSV / Markdown export
- **Admin console**: users/sessions/entities overview, account management,
  AI provider management (enabled by setting `ADMIN_TOKEN`)

## Deploy with Docker

```bash
git clone https://github.com/mavisoh/onefordone.git
cd onefordone
cp .env.example .env        # set ADMIN_TOKEN etc. — see the warning below
docker compose up -d
```

- Web UI: <http://localhost:8080> (point the login screen's server
  address at `http://localhost:8787` or your domain)
- API server: <http://localhost:8787>, health check:
  `curl http://127.0.0.1:8787/api/v2/health`
- Data lives in the `onefordone-data` Docker volume (SQLite + attachments)

> ⚠️ **Public-deployment warning**: the defaults `ALLOW_SIGNUP=true`
> (anyone can register) and `CORS_ORIGIN=*` (any cross-origin) are only
> suitable for local/LAN trials. Before exposing OneForDone to the internet:
>
> 1. Register your own account first, then set `ALLOW_SIGNUP=false` in `.env`
> 2. Set `CORS_ORIGIN` to your web origin, e.g. `https://onefordone.example.com`
> 3. Set a strong random `ADMIN_TOKEN` (`openssl rand -hex 32`); serve the
>    admin console over HTTPS only
> 4. Put an HTTPS reverse proxy in front (Nginx/Caddy examples in
>    [server/README.md](server/README.md))

Without Docker: the server needs Node.js ≥ 24 (built-in `node:sqlite`) —
`cd server && npm ci --omit=dev && npm start`. The web front end is plain
static files; serve `web/` with any static host. Full configuration:
[.env.example](.env.example) and [server/README.md](server/README.md);
API reference: [server/API.md](server/API.md).

## Clients

| Client | Directory | Notes |
| --- | --- | --- |
| Web | [`web/`](web/) | Static front end, no build step; offline-capable |
| Windows | [`app/`](app/) | .NET Framework + WebView2 shell (tray, hotkeys, widgets). Bring your own WebView2 SDK DLLs — see [app/README.md](app/README.md) |
| Android | [`android/`](android/) | Kotlin + Jetpack Compose, home-screen widgets, reminders. Build with `./gradlew assembleRelease`; signing config goes in `android/signing/` (not in repo) |
| Server | [`server/`](server/) | Fastify 5 + `ws` + SQLite (WAL), single-process, 44 automated tests |

Prebuilt APK / Windows packages are on the repository's **Releases** page
(build artifacts are not committed).

## Repository layout

```
web/       Web front end (static, no build)
server/    Node.js backend (API / sync / teams / AI / admin)
app/       Windows desktop shell (WebView2)
android/   Android client (Kotlin / Compose)
docs/      Promo art and mockups
tools/     Icon generation script and mapping
Dockerfile / docker-compose.yml   One-command self-hosting
```

## Disclaimer

OneForDone is an independent open-source project. It is **not affiliated with,
endorsed by, or authorized by TickTick （滴答清单） or its developer**, and
is not an official product of theirs. References to TickTick / Todoist /
Microsoft To Do are solely to describe backup-import compatibility
(nominative use). "TickTick" and related names are trademarks of their
respective owners.

## License

[AGPL-3.0](LICENSE) © Logan. In short: use, modify, and self-host freely;
if you offer a modified version as a network service, you must release
your modifications under the AGPL as well. Third-party components (Lucide
icons, Inter font, holiday data, …) are listed in
[LICENSE-third-party.md](LICENSE-third-party.md).
