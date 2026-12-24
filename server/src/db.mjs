import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { paths } from "./config.mjs";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -32000;
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 134217728;
PRAGMA wal_autocheckpoint = 1000;
PRAGMA journal_size_limit = 67108864;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT COLLATE NOCASE,
  phone         TEXT,
  display_name  TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  pro           INTEGER NOT NULL DEFAULT 0,
  inbox_id      TEXT,
  seq           INTEGER NOT NULL DEFAULT 0,
  settings      TEXT NOT NULL DEFAULT '{}',
  created_at    INTEGER NOT NULL,
  modified_at   INTEGER NOT NULL,
  disabled      INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)
  WHERE email IS NOT NULL AND email <> '';
CREATE UNIQUE INDEX IF NOT EXISTS users_phone ON users(phone)
  WHERE phone IS NOT NULL AND phone <> '';

CREATE TABLE IF NOT EXISTS tokens (
  token_hash   TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device       TEXT NOT NULL DEFAULT '',
  platform     TEXT NOT NULL DEFAULT '',
  device_id    TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  revoked      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens(user_id, revoked);

CREATE TABLE IF NOT EXISTS devices (
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id     TEXT NOT NULL,
  platform      TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL DEFAULT '',
  push_provider TEXT NOT NULL DEFAULT '',
  push_token    TEXT NOT NULL DEFAULT '',
  last_seen_at  INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS entities (
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            TEXT NOT NULL,
  id              TEXT NOT NULL,
  data            TEXT NOT NULL,
  etag            TEXT NOT NULL,
  seq             INTEGER NOT NULL,
  deleted         INTEGER NOT NULL DEFAULT 0,
  deleted_forever INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  modified_at     INTEGER NOT NULL,
  sort_order      REAL,
  parent_id       TEXT,
  project_id      TEXT,
  due_at          INTEGER,
  completed_at    INTEGER,
  PRIMARY KEY (user_id, type, id)
);
CREATE INDEX IF NOT EXISTS entities_check ON entities(user_id, seq);
CREATE INDEX IF NOT EXISTS entities_type ON entities(user_id, type, seq);
CREATE INDEX IF NOT EXISTS entities_due ON entities(user_id, type, due_at)
  WHERE due_at IS NOT NULL AND deleted = 0;
CREATE INDEX IF NOT EXISTS entities_parent ON entities(user_id, parent_id);
CREATE INDEX IF NOT EXISTS entities_project ON entities(user_id, project_id);

CREATE TABLE IF NOT EXISTS attachments (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type  TEXT NOT NULL DEFAULT '',
  entity_id    TEXT NOT NULL DEFAULT '',
  file_name    TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size         INTEGER NOT NULL,
  sha256       TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'file',
  created_at   INTEGER NOT NULL,
  deleted      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS attachments_user ON attachments(user_id, created_at);
CREATE INDEX IF NOT EXISTS attachments_entity ON attachments(user_id, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS reminder_log (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  occurrence  INTEGER NOT NULL,
  title       TEXT NOT NULL DEFAULT '',
  channel     TEXT NOT NULL DEFAULT 'push',
  created_at  INTEGER NOT NULL,
  delivered_at INTEGER,
  PRIMARY KEY (user_id, entity_type, entity_id, occurrence)
);
CREATE INDEX IF NOT EXISTS reminder_log_pending ON reminder_log(channel, created_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  key        TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 0,
  window_at  INTEGER NOT NULL
);

/* ---------- 团队 ---------- */
CREATE TABLE IF NOT EXISTS teams (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  color       TEXT NOT NULL DEFAULT '#4772FA',
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id  TEXT NOT NULL UNIQUE,
  created_at  INTEGER NOT NULL,
  modified_at INTEGER NOT NULL,
  deleted     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS teams_owner ON teams(owner_id);

CREATE TABLE IF NOT EXISTS team_members (
  team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'member',
  can_manage INTEGER NOT NULL DEFAULT 0,
  joined_at  INTEGER NOT NULL,
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members(user_id);

CREATE TABLE IF NOT EXISTS team_invites (
  code       TEXT PRIMARY KEY,
  team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'member',
  can_manage INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  max_uses   INTEGER NOT NULL DEFAULT 20,
  uses       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS team_invites_team ON team_invites(team_id);

CREATE TABLE IF NOT EXISTS team_tasks (
  id              TEXT PRIMARY KEY,
  team_id         TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  data            TEXT NOT NULL,
  etag            TEXT NOT NULL,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  modified_at     INTEGER NOT NULL,
  deleted         INTEGER NOT NULL DEFAULT 0,
  deleted_forever INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS team_tasks_team ON team_tasks(team_id, deleted);

/* ---------- AI ---------- */
CREATE TABLE IF NOT EXISTS ai_providers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  base_url   TEXT NOT NULL,
  api_key    TEXT NOT NULL,
  model      TEXT NOT NULL,
  priority   INTEGER NOT NULL DEFAULT 0,
  enabled    INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  modified_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_proposals (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actions    TEXT NOT NULL,
  summary    TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'pending',
  result     TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_proposals_user ON ai_proposals(user_id, status);
`;

export function openDatabase(file = paths.db) {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const version = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  if (!version) {
    db.prepare("INSERT INTO meta(key, value) VALUES ('schema_version', ?)").run("1");
  }
  return db;
}

export function closeDatabase(db) {
  try {
    db.exec("PRAGMA optimize");
  } catch {
    /* noop */
  }
  try {
    db.close();
  } catch {
    /* already closed */
  }
}

export function tx(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* noop */
    }
    throw err;
  }
}

export function currentSeq(db, userId) {
  const row = db.prepare("SELECT seq FROM users WHERE id = ?").get(userId);
  return row ? Number(row.seq) : 0;
}

export function nextSeq(db, userId) {
  const at = Date.now();
  db.prepare("UPDATE users SET seq = seq + 1, modified_at = ? WHERE id = ?").run(at, userId);
  const row = db.prepare("SELECT seq FROM users WHERE id = ?").get(userId);
  return Number(row.seq);
}

export function rowToEntity(row) {
  let data = {};
  try {
    data = JSON.parse(row.data);
  } catch {
    data = {};
  }
  const entity = {
    ...data,
    id: row.id,
    etag: row.etag,
    modifiedTime: row.modified_at,
  };
  if (row.created_at) entity.createdTime = entity.createdTime ?? row.created_at;
  if (row.deleted) entity.deleted = true;
  if (row.deleted_forever) entity.deletedForever = true;
  return entity;
}

export function rowToTombstone(row) {
  return {
    id: row.id,
    modifiedTime: row.modified_at,
    deleted: true,
    ...(row.deleted_forever ? { deletedForever: true } : {}),
  };
}

export function getUserById(db, id) {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) || null;
}

export function getUserByName(db, name) {
  if (!name) return null;
  return (
    db.prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE").get(name) ||
    db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE").get(name) ||
    db.prepare("SELECT * FROM users WHERE phone = ?").get(name) ||
    null
  );
}

export function userPublic(row) {
  if (!row) return null;
  let settings = {};
  try {
    settings = JSON.parse(row.settings || "{}");
  } catch {
    settings = {};
  }
  return {
    id: row.id,
    username: row.username,
    email: row.email || "",
    phone: row.phone || "",
    displayName: row.display_name || row.username,
    pro: !!row.pro,
    inboxId: row.inbox_id || "",
    settings,
    createdTime: row.created_at,
    modifiedTime: row.modified_at,
  };
}
