#!/usr/bin/env node
/*
 * 运维命令行：不需要启动 HTTP 服务即可管理账号。
 *   npm run cli -- list-users
 *   npm run cli -- create-user <用户名> <密码> [邮箱]
 *   npm run cli -- reset-password <用户名> <新密码>
 *   npm run cli -- delete-user <用户名> --yes
 *   npm run cli -- stats
 * 可通过环境变量 DATA_DIR 或 --data <目录> 指定数据目录。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.mjs";
import { createEntityStore } from "./entities.mjs";
import { closeDatabase, getUserByName, openDatabase, tx } from "./db.mjs";
import { hashPassword, normalizeEmail, normalizeUsername, revokeAllTokens, validatePassword } from "./auth.mjs";
import { uid } from "./util.mjs";

const argv = process.argv.slice(2);
let dataDir = config.dataDir;
const dataIndex = argv.indexOf("--data");
if (dataIndex >= 0) {
  dataDir = path.resolve(argv[dataIndex + 1] || ".");
  argv.splice(dataIndex, 2);
}
const yes = argv.includes("--yes");
const cmd = argv[0];
const rest = argv.slice(1).filter((a) => a !== "--yes");

function usage() {
  console.log(`onefordone-server 管理工具

用法:
  npm run cli -- list-users
  npm run cli -- create-user <用户名> <密码> [邮箱]
  npm run cli -- reset-password <用户名> <新密码>
  npm run cli -- delete-user <用户名> --yes
  npm run cli -- stats

数据目录: ${dataDir}
环境变量: DATA_DIR`);
}

if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
  usage();
  process.exit(0);
}

const file = path.join(dataDir, "onefordone.db");
if (!(await fs.stat(file).catch(() => null))) {
  console.error(`数据库不存在：${file}（请先启动一次服务，或检查 DATA_DIR）`);
  process.exit(1);
}
const db = openDatabase(file);
const store = createEntityStore(db);

try {
  switch (cmd) {
    case "list-users": {
      const rows = db
        .prepare("SELECT id, username, email, phone, display_name, pro, created_at, inbox_id FROM users ORDER BY created_at")
        .all();
      if (!rows.length) {
        console.log("暂无用户");
        break;
      }
      for (const row of rows) {
        console.log(
          `${row.username}\t${row.email || "-"}\t${row.phone || "-"}\t${row.id}\t创建于 ${new Date(row.created_at).toLocaleString()}`,
        );
      }
      console.log(`共 ${rows.length} 个用户`);
      break;
    }
    case "create-user": {
      const rawName = rest[0];
      const password = rest[1];
      const email = rest[2] ? normalizeEmail(rest[2]) : "";
      if (!rawName || !password) throw new Error("用法: create-user <用户名> <密码> [邮箱]");
      const username = normalizeUsername(rawName);
      validatePassword(password);
      if (getUserByName(db, username) || (email && getUserByName(db, email))) {
        throw new Error("用户名或邮箱已存在");
      }
      const id = uid("user");
      const at = Date.now();
      tx(db, () => {
        db.prepare(
          `INSERT INTO users(id, username, email, display_name, password_hash, pro, settings, created_at, modified_at)
           VALUES (?, ?, ?, ?, ?, 0, '{}', ?, ?)`,
        ).run(id, username, email || null, username, await hashPassword(password), at, at);
        store.ensureInbox(id);
      });
      console.log(`已创建用户 ${username}（${id}），收集箱已初始化`);
      break;
    }
    case "reset-password": {
      const name = rest[0];
      const password = rest[1];
      if (!name || !password) throw new Error("用法: reset-password <用户名> <密码>");
      const user = getUserByName(db, name);
      if (!user) throw new Error("用户不存在");
      validatePassword(password);
      tx(db, () => {
        db.prepare("UPDATE users SET password_hash = ?, modified_at = ? WHERE id = ?").run(await hashPassword(password), Date.now(), user.id);
        revokeAllTokens(db, user.id);
      });
      console.log(`已重置 ${user.username} 的密码，并吊销所有登录令牌`);
      break;
    }
    case "delete-user": {
      const name = rest[0];
      if (!name) throw new Error("用法: delete-user <用户名> --yes");
      const user = getUserByName(db, name);
      if (!user) throw new Error("用户不存在");
      if (!yes) {
        console.error(`将永久删除用户 ${user.username} 及其全部数据。确认请在命令末尾加 --yes`);
        process.exitCode = 1;
        break;
      }
      const files = db.prepare("SELECT storage_path FROM attachments WHERE user_id = ?").all(user.id);
      db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
      for (const f of files) await fs.unlink(f.storage_path).catch(() => {});
      console.log(`已删除用户 ${user.username}，清理附件 ${files.length} 个`);
      break;
    }
    case "stats": {
      const users = Number(db.prepare("SELECT COUNT(*) AS n FROM users").get().n);
      const rows = db
        .prepare("SELECT type, COUNT(*) AS n FROM entities WHERE deleted = 0 AND deleted_forever = 0 GROUP BY type ORDER BY n DESC")
        .all();
      const bytes = Number(db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM attachments WHERE deleted = 0").get().n);
      console.log(`用户: ${users}`);
      for (const row of rows) console.log(`${row.type}: ${row.n}`);
      console.log(`附件: ${(bytes / 1024 / 1024).toFixed(2)} MB`);
      console.log(`数据库: ${file}`);
      console.log(`附件目录: ${path.join(dataDir, "attachments")}`);
      break;
    }
    default:
      usage();
      process.exitCode = 1;
  }
} catch (err) {
  console.error(`错误: ${err.message}`);
  process.exitCode = 1;
} finally {
  closeDatabase(db);
}
