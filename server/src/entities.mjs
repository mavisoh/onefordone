import crypto from "node:crypto";
import { currentSeq, getUserById, nextSeq, rowToEntity, rowToTombstone, tx } from "./db.mjs";
import { badRequest, conflict, notFound, parseDateValue, sha256, toNumber, uid } from "./util.mjs";

/*
 * 实体服务：任务、清单、标签、过滤器、习惯、倒数日、番茄记录等共用一张
 * entities 表，用 (user_id, type, id) 区分。每条记录带 etag 与单调递增 seq，
 * 客户端用 /api/v3/batch/check/{point}?lastVersion=seq 增量拉取。
 */

const TYPE_ALIASES = new Map([
  ["task", "task"],
  ["tasks", "task"],
  ["project", "project"],
  ["projects", "project"],
  ["list", "project"],
  ["projectgroup", "projectGroup"],
  ["projectgroups", "projectGroup"],
  ["group", "projectGroup"],
  ["tag", "tag"],
  ["tags", "tag"],
  ["filter", "filter"],
  ["filters", "filter"],
  ["column", "column"],
  ["columns", "column"],
  ["kanban", "column"],
  ["matrix", "matrix"],
  ["matrixprofile", "matrix"],
  ["matrixprofiles", "matrix"],
  ["habit", "habit"],
  ["habits", "habit"],
  ["habitrecord", "habitRecord"],
  ["habitrecords", "habitRecord"],
  ["habitrecorditem", "habitRecord"],
  ["habitsection", "habitSection"],
  ["habitsections", "habitSection"],
  ["countdown", "countdown"],
  ["countdowns", "countdown"],
  ["pomodoro", "pomodoro"],
  ["pomodoros", "pomodoro"],
  ["focus", "pomodoro"],
  ["focusrecord", "pomodoro"],
  ["template", "template"],
  ["templates", "template"],
  ["comment", "comment"],
  ["comments", "comment"],
  ["activity", "activity"],
  ["activities", "activity"],
  ["settings", "settings"],
  ["setting", "settings"],
  ["user", "user"],
]);

export const SYNCABLE_TYPES = [
  "projectGroup",
  "project",
  "tag",
  "filter",
  "column",
  "matrix",
  "habitSection",
  "habit",
  "habitRecord",
  "countdown",
  "template",
  "task",
  "pomodoro",
  "comment",
  "activity",
  "settings",
];

const CHECK_ARRAY_KEYS = {
  project: "projectProfiles",
  projectGroup: "projectGroups",
  tag: "tags",
  filter: "filters",
  column: "columns",
  matrix: "matrixProfiles",
  habit: "habits",
  habitRecord: "habitRecords",
  habitSection: "habitSections",
  countdown: "countdowns",
  pomodoro: "pomodoros",
  template: "templates",
  comment: "comments",
  activity: "activities",
};

const OP_ORDER = ["add", "update", "trash", "restore", "deleteForever"];
const TYPE_ORDER = [
  "projectGroup",
  "project",
  "tag",
  "filter",
  "matrix",
  "column",
  "habitSection",
  "habit",
  "habitRecord",
  "countdown",
  "template",
  "task",
  "pomodoro",
  "comment",
  "activity",
  "settings",
  "user",
];

const RESERVED_KEYS = new Set(["etag", "seq", "_seq", "userId", "deletedForever", "deletedInTrash", "_op", "_type"]);

export function normalizeType(raw) {
  if (!raw) return "";
  const key = String(raw).replace(/[\s_-]/g, "").toLowerCase();
  return TYPE_ALIASES.get(key) || String(raw);
}

function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function clampText(value, max) {
  if (value == null) return "";
  const s = typeof value === "string" ? value : String(value);
  return s.length > max ? s.slice(0, max) : s;
}

function normalizeDateField(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const t = Date.parse(value);
    return Number.isNaN(t) ? value : value;
  }
  return value;
}

function defaultColor(seed) {
  const palette = ["#4772FA", "#FF7043", "#26A69A", "#AB47BC", "#FFA000", "#5C6BC0", "#66BB6A", "#EF5350"];
  let h = 0;
  for (const c of String(seed || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

function normalizeId(value, type) {
  if (value == null || value === "") return uid(type === "habitRecord" ? "hr" : type);
  const id = String(value).trim();
  if (!id || id.length > 128 || /[\s/\\]/.test(id)) {
    throw badRequest("id 不合法");
  }
  return id;
}

function normalizeBase(type, input, existing) {
  const data = {};
  for (const [key, value] of Object.entries(input)) {
    if (RESERVED_KEYS.has(key)) continue;
    if (value !== undefined) data[key] = value;
  }
  const createdAt = Number(
    parseDateValue(input.createdTime)?.getTime?.() ??
      (typeof input.createdTime === "number" ? input.createdTime : 0) ??
      0,
  );
  data.id = normalizeId(input.id, type);
  data.createdTime = Number.isFinite(createdAt) && createdAt > 0 ? createdAt : existing?.createdTime || Date.now();
  data.modifiedTime = Date.now();
  return data;
}

function normalizeTask(data, ctx) {
  data.title = clampText(data.title, 5000);
  data.content = clampText(data.content, 200_000);
  data.desc = data.desc != null ? clampText(data.desc, 2000) : "";
  data.priority = Math.max(0, Math.min(5, Number(data.priority) || 0));
  if (data.status == null && data.completedTime) data.status = 2;
  data.status = Number(data.status) === 2 ? 2 : 0;
  if (data.isAllDay == null) {
    data.isAllDay = typeof data.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.dueDate);
  }
  data.isAllDay = !!data.isAllDay;
  data.kind = data.kind || "TEXT";
  data.tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t)).slice(0, 100) : [];
  data.reminder = Array.isArray(data.reminder) ? data.reminder.slice(0, 20) : data.reminder || [];
  data.attachments = Array.isArray(data.attachments) ? data.attachments.slice(0, 200) : [];
  data.dueDate = normalizeDateField(data.dueDate);
  data.startDate = normalizeDateField(data.startDate);
  data.completedTime = normalizeDateField(data.completedTime);
  if (data.status === 2 && !data.completedTime) data.completedTime = new Date().toISOString();
  if (data.status !== 2) data.completedTime = null;
  if (data.projectId === "inbox" || data.projectId == null || data.projectId === "") {
    data.projectId = ctx.inboxId;
  } else {
    data.projectId = String(data.projectId);
  }
  if (!data.projectId) throw badRequest("缺少 projectId");
  if (data.projectId !== ctx.inboxId) {
    const project = ctx.get("project", data.projectId);
    if (!project) throw badRequest("清单不存在", { projectId: data.projectId });
  }
  if (data.parentId != null && data.parentId !== "") {
    data.parentId = String(data.parentId);
    if (data.parentId === data.id) throw badRequest("任务不能以自己为父任务");
  } else {
    data.parentId = null;
  }
  if (data.sortOrder != null && Number.isFinite(Number(data.sortOrder))) {
    data.sortOrder = Number(data.sortOrder);
  } else if (ctx.existing?.sortOrder != null) {
    data.sortOrder = ctx.existing.sortOrder;
  }
  return data;
}

export function normalizeEntity(type, input, existing, ctx) {
  if (!isPlainObject(input)) throw badRequest("实体必须是 JSON 对象");
  const data = normalizeBase(type, input, existing);

  switch (type) {
    case "task":
      return normalizeTask(data, ctx);

    case "project": {
      data.name = clampText(data.name ?? data.title, 200) || "未命名清单";
      data.color = data.color || defaultColor(data.id);
      data.viewMode = data.viewMode || "list";
      data.kind = data.kind || "TASK";
      data.closed = !!data.closed;
      data.groupId = data.groupId || null;
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      delete data.inbox;
      return data;
    }

    case "projectGroup": {
      data.name = clampText(data.name, 120) || "未命名分组";
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "tag": {
      data.name = clampText(data.name ?? data.label, 60).trim();
      if (!data.name) throw badRequest("标签名不能为空");
      data.color = data.color || defaultColor(data.name);
      data.parent = data.parent || null;
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "filter": {
      data.name = clampText(data.name, 120) || "未命名过滤器";
      data.rule = typeof data.rule === "string" ? data.rule : JSON.stringify(data.rule || {});
      data.color = data.color || defaultColor(data.name);
      return data;
    }

    case "column": {
      data.name = clampText(data.name, 120) || "未命名分组";
      data.projectId = data.projectId ? String(data.projectId) : ctx.inboxId;
      if (!data.projectId) throw badRequest("缺少 projectId");
      if (data.projectId !== ctx.inboxId && !ctx.get("project", data.projectId)) {
        throw badRequest("清单不存在");
      }
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "matrix": {
      data.name = clampText(data.name, 120) || "未命名矩阵";
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "habit": {
      data.name = clampText(data.name, 200) || "新习惯";
      data.icon = data.icon || "Check";
      data.color = data.color || defaultColor(data.id);
      data.sectionId = data.sectionId || null;
      data.archived = !!data.archived;
      data.type = data.type || "Boolean";
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "habitRecord": {
      data.habitId = data.habitId ? String(data.habitId) : "";
      if (!data.habitId) throw badRequest("缺少 habitId");
      data.checkinDate = String(data.checkinDate || data.date || "").slice(0, 10);
      if (!data.checkinDate) throw badRequest("缺少 checkinDate");
      data.checkinTime = normalizeDateField(data.checkinTime);
      data.opTime = normalizeDateField(data.opTime) || Date.now();
      data.status = Number(data.status) === 2 ? 2 : 1;
      data.value = Number(data.value) || 0;
      return data;
    }

    case "habitSection": {
      data.name = clampText(data.name, 120) || "未命名分组";
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "countdown": {
      data.name = clampText(data.name, 200) || "新的倒数日";
      data.date = normalizeDateField(data.date);
      if (!data.date) throw badRequest("缺少日期");
      data.repeat = data.repeat || "";
      data.color = data.color || defaultColor(data.id);
      if (!Number.isFinite(Number(data.sortOrder))) delete data.sortOrder;
      else data.sortOrder = Number(data.sortOrder);
      return data;
    }

    case "pomodoro": {
      data.focusDuration = Math.max(0, Number(data.focusDuration ?? data.duration) || 0);
      data.startTime = normalizeDateField(data.startTime);
      data.endTime = normalizeDateField(data.endTime);
      data.type = data.type ?? "Focus";
      data.note = clampText(data.note, 5000);
      return data;
    }

    case "template": {
      data.name = clampText(data.name, 200) || "未命名模板";
      data.content = clampText(data.content, 200_000);
      return data;
    }

    case "comment": {
      data.content = clampText(data.content ?? data.text, 100_000);
      if (!data.content) throw badRequest("评论内容不能为空");
      data.targetId = data.targetId ? String(data.targetId) : "";
      return data;
    }

    case "activity": {
      data.content = clampText(data.content ?? data.text, 100_000);
      return data;
    }

    case "settings": {
      return data;
    }

    default:
      return data;
  }
}

function extractIndexes(type, data) {
  let dueAt = null;
  let completedAt = null;
  let projectId = null;
  let parentId = null;
  if (type === "task") {
    const allDayTime = typeof data.remindTime === "string" && /^\d{1,2}:\d{2}/.test(data.remindTime) ? data.remindTime : "09:00";
    const due = parseDateValue(data.dueDate, allDayTime);
    dueAt = due ? due.getTime() : null;
    const completed = parseDateValue(data.completedTime);
    completedAt = completed ? completed.getTime() : null;
    projectId = data.projectId || null;
    parentId = data.parentId || null;
  } else if (type === "countdown") {
    const d = parseDateValue(data.date);
    dueAt = d ? d.getTime() : null;
  } else if (type === "column") {
    projectId = data.projectId || null;
  } else if (type === "habitRecord") {
    parentId = data.habitId || null;
  } else if (type === "habit") {
    parentId = data.sectionId || null;
  } else if (type === "comment") {
    parentId = data.targetId || null;
  }
  return {
    dueAt,
    completedAt,
    projectId,
    parentId,
    sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : null,
  };
}

function serializeData(data) {
  return JSON.stringify(data);
}

export function makeEtag(data) {
  return sha256(`${serializeData(data)}:${data.modifiedTime}`);
}

function getRow(db, userId, type, id) {
  return db
    .prepare("SELECT * FROM entities WHERE user_id = ? AND type = ? AND id = ?")
    .get(userId, type, id);
}

function rowToCheckEntity(row) {
  const entity = rowToEntity(row);
  delete entity.deleted;
  delete entity.deletedForever;
  return entity;
}

export class EntityStore {
  constructor(db, { onChange } = {}) {
    this.db = db;
    this.onChange = typeof onChange === "function" ? onChange : null;
    this.teamRouter = null;
    this.trashGuard = null;
  }

  setTeamRouter(fn) {
    this.teamRouter = typeof fn === "function" ? fn : null;
  }

  /* 团队副本不能在成员个人回收站里被“清空/自动过期”永久删除；由服务端注入判定 */
  setTrashGuard(fn) {
    this.trashGuard = typeof fn === "function" ? fn : null;
  }

  _trashRows(userId, rows) {
    if (!this.trashGuard) return rows;
    return rows.filter((row) => !this.trashGuard(userId, row.type, row.id));
  }

  ensureInbox(userId) {
    const user = getUserById(this.db, userId);
    if (!user) throw notFound("用户不存在");
    if (user.inbox_id) {
      const row = getRow(this.db, userId, "project", user.inbox_id);
      if (row && !row.deleted && !row.deleted_forever) return user.inbox_id;
      if (row) {
        /* 收集箱被误删/清空回收站时恢复它，避免任务无家可归 */
        const seq = nextSeq(this.db, userId);
        this.db
          .prepare("UPDATE entities SET deleted = 0, deleted_forever = 0, seq = ?, modified_at = ? WHERE user_id = ? AND type = 'project' AND id = ?")
          .run(seq, Date.now(), userId, user.inbox_id);
        return user.inbox_id;
      }
    }
    const id = uid("inbox");
    const at = Date.now();
    const data = {
      id,
      name: "收集箱",
      color: "#4772FA",
      viewMode: "list",
      kind: "TASK",
      closed: false,
      groupId: null,
      sortOrder: -1000,
      inbox: true,
      createdTime: at,
      modifiedTime: at,
    };
    const seq = nextSeq(this.db, userId);
    const { dueAt, completedAt, projectId, parentId, sortOrder } = extractIndexes("project", data);
    const etag = makeEtag(data);
    this.db
      .prepare(
        `INSERT INTO entities(user_id, type, id, data, etag, seq, deleted, deleted_forever,
          created_at, modified_at, sort_order, parent_id, project_id, due_at, completed_at)
         VALUES (?, 'project', ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(userId, id, serializeData(data), etag, seq, at, at, sortOrder, parentId, projectId, dueAt, completedAt);
    this.db.prepare("UPDATE users SET inbox_id = ?, modified_at = ? WHERE id = ?").run(id, at, userId);
    return id;
  }

  get(userId, type, id, { includeDeleted = false } = {}) {
    const canonical = normalizeType(type);
    const row = getRow(this.db, userId, canonical, String(id));
    if (!row) return null;
    if (!includeDeleted && (row.deleted || row.deleted_forever)) return null;
    const entity = rowToEntity(row);
    delete entity.deletedForever;
    if (!includeDeleted) delete entity.deleted;
    return entity;
  }

  getRow(userId, type, id) {
    return getRow(this.db, userId, normalizeType(type), String(id));
  }

  list(userId, type, options = {}) {
    const canonical = normalizeType(type);
    const {
      projectId,
      parentId,
      includeDeleted = false,
      sinceSeq = 0,
      limit = 1000,
      offset = 0,
      order = "sort",
    } = options;
    const where = ["user_id = ?", "type = ?"];
    const params = [userId, canonical];
    if (sinceSeq > 0) {
      where.push("seq > ?");
      params.push(Math.trunc(sinceSeq));
    }
    if (!includeDeleted) where.push("deleted = 0 AND deleted_forever = 0");
    if (projectId != null) {
      where.push("project_id = ?");
      params.push(String(projectId));
    }
    if (parentId != null) {
      where.push("parent_id = ?");
      params.push(String(parentId));
    }
    const orderSql =
      order === "seq" ? "seq ASC" : order === "modified" ? "modified_at DESC" : "COALESCE(sort_order, 1e18) ASC, created_at ASC";
    const rows = this.db
      .prepare(`SELECT * FROM entities WHERE ${where.join(" AND ")} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
      .all(...params, Math.min(10_000, Math.max(1, Math.trunc(limit))), Math.max(0, Math.trunc(offset)));
    return rows.map((row) => {
      const entity = rowToEntity(row);
      delete entity.deletedForever;
      if (!includeDeleted) delete entity.deleted;
      return entity;
    });
  }

  count(userId, type, options = {}) {
    const canonical = normalizeType(type);
    const where = ["user_id = ?", "type = ?", "deleted = 0", "deleted_forever = 0"];
    const params = [userId, canonical];
    if (options.projectId != null) {
      where.push("project_id = ?");
      params.push(String(options.projectId));
    }
    if (options.parentId != null) {
      where.push("parent_id = ?");
      params.push(String(options.parentId));
    }
    return Number(this.db.prepare(`SELECT COUNT(*) AS n FROM entities WHERE ${where.join(" AND ")}`).get(...params).n);
  }

  upsert(userId, type, input, { op = "update", expectedEtag = null, inboxId = null, silent = false } = {}) {
    const canonical = normalizeType(type);
    if (!SYNCABLE_TYPES.includes(canonical)) throw badRequest(`不支持的实体类型：${type}`);
    const idRaw = input?.id != null ? String(input.id) : "";
    const existingRow = idRaw ? getRow(this.db, userId, canonical, idRaw) : null;
    const existing = existingRow ? rowToEntity(existingRow) : null;
    if (expectedEtag && existingRow && expectedEtag !== existingRow.etag) {
      throw conflict("数据已被其他设备修改", { currentEtag: existingRow.etag, current: rowToEntity(existingRow) });
    }
    if (existingRow?.deleted_forever) {
      /* 永久删除后的 id 视为已释放，允许重新创建 */
    } else if (op === "update" && !existingRow) {
      /* 离线端可能带着旧数据回来，按创建处理 */
    }

    const ctx = {
      inboxId: inboxId ?? this.ensureInbox(userId),
      existing,
      get: (t, id) => this.get(userId, t, id),
    };
    const data = normalizeEntity(canonical, input, existing, ctx);
    const id = data.id;
    if (canonical === "settings") data.id = "settings";
    if (existing?.createdTime) data.createdTime = existing.createdTime;
    data.modifiedTime = Date.now();

    /* 新实体未指定排序时排到同范围末尾 */
    if (data.sortOrder == null && (!existing || existingRow?.deleted)) {
      const scopeType = canonical;
      const scopeProject = canonical === "task" || canonical === "column" ? data.projectId : null;
      const row = scopeProject
        ? this.db
            .prepare(
              `SELECT COALESCE(MAX(sort_order), 0) AS m FROM entities
               WHERE user_id = ? AND type = ? AND project_id = ? AND deleted = 0`,
            )
            .get(userId, scopeType, scopeProject)
        : this.db
            .prepare(
              `SELECT COALESCE(MAX(sort_order), 0) AS m FROM entities
               WHERE user_id = ? AND type = ? AND deleted = 0`,
            )
            .get(userId, scopeType);
      data.sortOrder = Number(row?.m || 0) + 1000;
    }

    const idx = extractIndexes(canonical, data);
    const seq = nextSeq(this.db, userId);
    const etag = makeEtag(data);
    const at = Date.now();
    const isDeleted = canonical === "settings" ? 0 : existingRow ? existingRow.deleted : 0;
    this.db
      .prepare(
        `INSERT INTO entities(user_id, type, id, data, etag, seq, deleted, deleted_forever,
          created_at, modified_at, sort_order, parent_id, project_id, due_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, type, id) DO UPDATE SET
           data = excluded.data,
           etag = excluded.etag,
           seq = excluded.seq,
           deleted = excluded.deleted,
           deleted_forever = 0,
           modified_at = excluded.modified_at,
           sort_order = excluded.sort_order,
           parent_id = excluded.parent_id,
           project_id = excluded.project_id,
           due_at = excluded.due_at,
           completed_at = excluded.completed_at`,
      )
      .run(
        userId,
        canonical,
        id,
        serializeData(data),
        etag,
        seq,
        isDeleted,
        data.createdTime,
        data.modifiedTime,
        idx.sortOrder,
        idx.parentId,
        idx.projectId,
        idx.dueAt,
        idx.completedAt,
      );

    if (canonical === "settings") {
      this.db.prepare("UPDATE users SET settings = ?, modified_at = ? WHERE id = ?").run(serializeData(data), at, userId);
    }

    if (!silent && this.onChange) this.onChange(userId, [{ type: canonical, id, op: "upsert" }], seq);
    return { id, etag, seq, entity: this.get(userId, canonical, id, { includeDeleted: true }) };
  }

  _mark(userId, type, id, { deleted, forever, cascade = true }) {
    const row = getRow(this.db, userId, type, id);
    const at = Date.now();
    if (type === "project") {
      const user = getUserById(this.db, userId);
      if (user?.inbox_id === id) throw badRequest("收集箱不能删除");
    }
    if (!deleted && row?.deleted_forever) throw badRequest("已永久删除的条目无法恢复");
    if (!row) {
      if (forever) {
        const seq = nextSeq(this.db, userId);
        this.db
          .prepare(
            `INSERT INTO entities(user_id, type, id, data, etag, seq, deleted, deleted_forever,
              created_at, modified_at)
             VALUES (?, ?, ?, '{}', ?, ?, 1, 1, ?, ?)`,
          )
          .run(userId, type, id, sha256(`${id}:${seq}`), seq, at, at);
        return { id, seq, existed: false };
      }
      return null;
    }
    const seq = nextSeq(this.db, userId);
    this.db
      .prepare(
        `UPDATE entities SET deleted = ?, deleted_forever = ?, seq = ?, modified_at = ?, etag = ?
         WHERE user_id = ? AND type = ? AND id = ?`,
      )
      .run(deleted ? 1 : 0, forever ? 1 : 0, seq, at, sha256(`${row.etag}:${seq}:${deleted}:${forever}`), userId, type, id);
    /* 删除时清掉 due_at，避免已删除任务仍触发提醒；恢复时按数据重建索引 */
    if (deleted) {
      this.db.prepare("UPDATE entities SET due_at = NULL WHERE user_id = ? AND type = ? AND id = ?").run(userId, type, id);
    } else {
      let data = {};
      try {
        data = JSON.parse(row.data);
      } catch {
        data = {};
      }
      const idx = extractIndexes(type, data);
      this.db
        .prepare("UPDATE entities SET due_at = ?, completed_at = ?, project_id = ?, parent_id = ?, sort_order = ? WHERE user_id = ? AND type = ? AND id = ?")
        .run(idx.dueAt, idx.completedAt, idx.projectId, idx.parentId, idx.sortOrder, userId, type, id);
    }
    if (cascade) this._cascade(userId, type, id, { deleted, forever, at });
    return { id, seq, existed: true };
  }

  _cascade(userId, type, id, { deleted, forever, at = Date.now() }) {
    let childRows = [];
    if (type === "task") {
      childRows = this.db
        .prepare(
          `WITH RECURSIVE kids(id) AS (
             SELECT id FROM entities WHERE user_id = ? AND type = 'task' AND parent_id = ?
             UNION ALL
             SELECT e.id FROM entities e JOIN kids k ON e.parent_id = k.id
             WHERE e.user_id = ? AND e.type = 'task'
           )
           SELECT id, type, etag, data, deleted_forever FROM entities
           WHERE user_id = ? AND type = 'task' AND id IN (SELECT id FROM kids)`,
        )
        .all(userId, id, userId, userId);
    } else if (type === "project") {
      childRows = this.db
        .prepare(
          `SELECT id, type, etag, data, deleted_forever FROM entities
           WHERE user_id = ? AND type IN ('task', 'column') AND project_id = ?`,
        )
        .all(userId, id);
    } else if (type === "habit") {
      childRows = this.db
        .prepare(
          `SELECT id, type, etag, data, deleted_forever FROM entities
           WHERE user_id = ? AND type = 'habitRecord' AND parent_id = ?`,
        )
        .all(userId, id);
    }
    if (!childRows.length) return;
    childRows = childRows.filter((row) => !row.deleted_forever);
    for (const row of childRows) {
      let idx = { dueAt: null, completedAt: null, projectId: null, parentId: null, sortOrder: null };
      if (!deleted) {
        try {
          idx = extractIndexes(row.type, JSON.parse(row.data));
        } catch {
          /* 保留空索引 */
        }
      }
      const seq = nextSeq(this.db, userId);
      if (deleted) {
        /* 删除保留 project_id/parent_id，恢复时才能找到级联子项 */
        this.db
          .prepare(
            `UPDATE entities SET deleted = 1, deleted_forever = ?, seq = ?, modified_at = ?, etag = ?, due_at = NULL
             WHERE user_id = ? AND type = ? AND id = ?`,
          )
          .run(forever ? 1 : 0, seq, at, sha256(`${row.etag}:${seq}`), userId, row.type, row.id);
      } else {
        this.db
          .prepare(
            `UPDATE entities SET deleted = 0, deleted_forever = 0, seq = ?, modified_at = ?, etag = ?,
               due_at = ?, completed_at = ?, project_id = ?, parent_id = ?, sort_order = ?
             WHERE user_id = ? AND type = ? AND id = ?`,
          )
          .run(
            seq,
            at,
            sha256(`${row.etag}:${seq}`),
            idx.dueAt,
            idx.completedAt,
            idx.projectId,
            idx.parentId,
            idx.sortOrder,
            userId,
            row.type,
            row.id,
          );
      }
    }
  }

  trash(userId, type, id) {
    const canonical = normalizeType(type);
    const result = this._mark(userId, canonical, String(id), { deleted: true, forever: false });
    if (result && this.onChange) {
      /* _mark 的级联会产生更大的 seq，广播时用当前检查点，其他端才会立即拉取 */
      this.onChange(userId, [{ type: canonical, id: String(id), op: "trash" }], currentSeq(this.db, userId));
    }
    return result;
  }

  restore(userId, type, id) {
    const canonical = normalizeType(type);
    const result = this._mark(userId, canonical, String(id), { deleted: false, forever: false });
    if (result && this.onChange) {
      this.onChange(userId, [{ type: canonical, id: String(id), op: "restore" }], currentSeq(this.db, userId));
    }
    return result;
  }

  deleteForever(userId, type, id) {
    const canonical = normalizeType(type);
    const result = this._mark(userId, canonical, String(id), { deleted: true, forever: true });
    if (result && this.onChange) {
      this.onChange(userId, [{ type: canonical, id: String(id), op: "deleteForever" }], currentSeq(this.db, userId));
    }
    return result;
  }

  applyBatch(userId, body, defaultType = "") {
    const ops = [];
    /* 实体类型优先取 entityType/_type，其次 URL 上的类型，最后才是 item.type。
       这样番茄记录里的业务字段 type（0=专注）不会被误当成实体类型。 */
    const typeOf = (item) => {
      if (isPlainObject(item) && item.entityType) return item.entityType;
      if (isPlainObject(item) && item._type) return item._type;
      if (isPlainObject(item) && typeof item.type === "string") {
        const candidate = normalizeType(item.type);
        if (SYNCABLE_TYPES.includes(candidate)) return candidate;
      }
      if (defaultType) return defaultType;
      if (isPlainObject(item) && typeof item.type === "string") return item.type;
      return "";
    };
    const push = (type, id, op, data, etag) => {
      const canonical = normalizeType(type || defaultType);
      if (!canonical) throw badRequest("缺少实体类型");
      ops.push({ type: canonical, id: id != null ? String(id) : data?.id != null ? String(data.id) : "", op, data, etag });
    };

    if (Array.isArray(body)) {
      for (const item of body) {
        if (!isPlainObject(item)) continue;
        push(typeOf(item), item.id, item._op || "update", item, item.etag || null);
      }
    } else if (isPlainObject(body) && Array.isArray(body.changes)) {
      for (const item of body.changes) {
        if (!isPlainObject(item)) continue;
        push(typeOf(item), item.id, item.op || "update", item.data ?? item, item.etag || null);
      }
    } else if (isPlainObject(body) && body.id != null && (body.entityType || body._type || body.type || defaultType)) {
      push(typeOf(body), body.id, body.op || "update", body.data ?? body, body.etag || null);
    } else if (isPlainObject(body)) {
      const bucket = (key, op) => {
        for (const item of Array.isArray(body[key]) ? body[key] : []) {
          if (typeof item === "string" || typeof item === "number") {
            push(defaultType, item, op, null, null);
          } else if (isPlainObject(item)) {
            push(typeOf(item), item.id, op, item, item.etag || null);
          }
        }
      };
      bucket("add", "add");
      bucket("update", "update");
      bucket("delete", "trash");
      bucket("deletedInTrash", "trash");
      bucket("deletedForever", "deleteForever");
      bucket("restore", "restore");
    } else {
      throw badRequest("批量请求体格式不正确");
    }

    if (!ops.length) return { id2etag: {}, id2error: {}, checkPoint: currentSeq(this.db, userId), changed: [] };

    const sorted = ops
      .map((op, i) => ({ ...op, i }))
      .sort((a, b) => {
        const ta = TYPE_ORDER.indexOf(a.type);
        const tb = TYPE_ORDER.indexOf(b.type);
        if (ta !== tb) return ta - tb;
        const oa = OP_ORDER.indexOf(a.op);
        const ob = OP_ORDER.indexOf(b.op);
        if (oa !== ob) return oa - ob;
        return a.i - b.i;
      });

    const id2etag = {};
    const id2error = {};
    const changed = [];
    let checkpoint = currentSeq(this.db, userId);

    tx(this.db, () => {
      for (const op of sorted) {
        const key = op.id || `${op.type}:${op.i}`;
        try {
          if (this.teamRouter) {
            const handled = this.teamRouter(userId, op);
            if (handled) {
              if (handled.id && handled.etag) id2etag[handled.id] = handled.etag;
              /* fanout 已经向每个成员广播过 sync，这里不再重复进入 changed */
              continue;
            }
          }
          if (op.op === "deleteForever") {
            if (!op.id) throw badRequest("缺少 id");
            this._mark(userId, op.type, op.id, { deleted: true, forever: true });
            changed.push({ type: op.type, id: op.id, op: "deleteForever" });
            continue;
          }
          if (op.op === "trash" || op.op === "delete") {
            if (!op.id) throw badRequest("缺少 id");
            this._mark(userId, op.type, op.id, { deleted: true, forever: false });
            changed.push({ type: op.type, id: op.id, op: "trash" });
            continue;
          }
          if (op.op === "restore") {
            if (!op.id) throw badRequest("缺少 id");
            this._mark(userId, op.type, op.id, { deleted: false, forever: false });
            changed.push({ type: op.type, id: op.id, op: "restore" });
            continue;
          }
          if (!isPlainObject(op.data)) throw badRequest("实体数据缺失");
          const input = { ...op.data };
          if (op.id && !input.id) input.id = op.id;
          const result = this.upsert(userId, op.type, input, {
            op: op.op === "add" ? "add" : "update",
            expectedEtag: op.etag,
            silent: true,
          });
          id2etag[result.id] = result.etag;
          changed.push({ type: op.type, id: result.id, op: op.op === "add" ? "add" : "update" });
        } catch (err) {
          id2error[key] = {
            code: err.code || "error",
            message: err.message || "操作失败",
            ...(err.details ? { details: err.details } : {}),
          };
        }
      }
      checkpoint = currentSeq(this.db, userId);
    });

    if (changed.length && this.onChange) this.onChange(userId, changed, checkpoint);
    return { id2etag, id2error, checkPoint: checkpoint, changed };
  }

  check(userId, lastVersion = 0, { limit = 5000, point = "" } = {}) {
    const since = Math.max(0, Math.trunc(Number(lastVersion) || 0));
    const full = since === 0;
    const user = getUserById(this.db, userId);
    const checkpoint = currentSeq(this.db, userId);
    const pageLimit = Math.max(1, Math.min(50_000, Math.trunc(limit) || 5000));
    let rows = this.db
      .prepare("SELECT * FROM entities WHERE user_id = ? AND seq > ? ORDER BY seq ASC, type ASC LIMIT ?")
      .all(userId, since, pageLimit + 1);
    const hasMore = rows.length > pageLimit;
    let nextLastVersion = null;
    if (hasMore) {
      rows = rows.slice(0, pageLimit);
      nextLastVersion = Number(rows[rows.length - 1].seq);
    }

    const syncTaskBean = { add: [], update: [], delete: [], deletedInTrash: [], deletedForever: [] };
    const arrays = {};
    const trash = {};
    const purged = {};
    const changes = [];
    let settings = null;

    for (const key of Object.values(CHECK_ARRAY_KEYS)) arrays[key] = [];

    for (const row of rows) {
      const type = row.type;
      if (type === "task") {
        if (row.deleted_forever) {
          syncTaskBean.deletedForever.push(row.id);
          (purged.task ||= []).push(row.id);
          changes.push({ type, op: "deleteForever", id: row.id });
        } else if (row.deleted) {
          syncTaskBean.deletedInTrash.push(row.id);
          (trash.task ||= []).push(row.id);
          changes.push({ type, op: "trash", id: row.id });
        } else {
          const entity = rowToCheckEntity(row);
          (full ? syncTaskBean.add : syncTaskBean.update).push(entity);
          changes.push({ type, op: full ? "add" : "update", entity });
        }
        continue;
      }
      if (type === "settings") {
        if (!row.deleted && !row.deleted_forever) {
          try {
            settings = JSON.parse(row.data);
            delete settings.id;
            changes.push({ type, op: full ? "add" : "update", entity: { ...settings, id: "settings" } });
          } catch {
            settings = {};
          }
        }
        continue;
      }
      if (row.deleted_forever) {
        (purged[type] ||= []).push(row.id);
        changes.push({ type, op: "deleteForever", id: row.id });
        continue;
      }
      if (row.deleted) {
        (trash[type] ||= []).push(row.id);
        changes.push({ type, op: "trash", id: row.id });
        continue;
      }
      const entity = rowToCheckEntity(row);
      const key = CHECK_ARRAY_KEYS[type] || `${type}s`;
      if (!arrays[key]) arrays[key] = [];
      arrays[key].push(entity);
      changes.push({ type, op: full ? "add" : "update", entity });
    }

    const result = {
      checkPoint: checkpoint,
      checkpoint,
      full,
      serverTime: Date.now(),
      inboxId: user?.inbox_id || "",
      syncTaskBean,
      ...arrays,
      trash,
      purged,
      changes,
      settings,
      remindChanges: [],
    };

    if (full) {
      const taskRows = this.db
        .prepare(
          `SELECT id, project_id FROM entities
           WHERE user_id = ? AND type = 'task' AND deleted = 0 AND deleted_forever = 0
           ORDER BY project_id ASC, COALESCE(sort_order, 1e18) ASC, created_at ASC`,
        )
        .all(userId);
      const order = {};
      for (const row of taskRows) {
        (order[row.project_id] ||= []).push(row.id);
      }
      result.syncTaskOrderBean = order;
      result.syncOrderBean = order;
      result.order = order;
    } else {
      result.syncTaskOrderBean = null;
      result.syncOrderBean = null;
    }
    result.hasMore = hasMore;
    if (hasMore) result.nextLastVersion = nextLastVersion;
    return result;
  }

  search(userId, query, { limit = 100, includeCompleted = true, projectId = null } = {}) {
    const q = String(query || "").trim();
    if (!q) return [];
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const where = [
      "user_id = ?",
      "type = 'task'",
      "deleted = 0",
      "deleted_forever = 0",
      "(data LIKE ? ESCAPE '\\')",
    ];
    const params = [userId, like];
    if (!includeCompleted) where.push("COALESCE(completed_at, 0) = 0");
    if (projectId) {
      where.push("project_id = ?");
      params.push(String(projectId));
    }
    const rows = this.db
      .prepare(`SELECT * FROM entities WHERE ${where.join(" AND ")} ORDER BY modified_at DESC LIMIT ?`)
      .all(...params, Math.max(1, Math.min(1000, limit)));
    return rows.map(rowToCheckEntity);
  }

  completed(userId, { from = 0, to = Date.now(), projectId = null, limit = 500, offset = 0 } = {}) {
    const where = ["user_id = ?", "type = 'task'", "deleted = 0", "deleted_forever = 0", "completed_at IS NOT NULL"];
    const params = [userId];
    if (from) {
      where.push("completed_at >= ?");
      params.push(Number(from));
    }
    if (to) {
      where.push("completed_at <= ?");
      params.push(Number(to));
    }
    if (projectId) {
      where.push("project_id = ?");
      params.push(String(projectId));
    }
    const rows = this.db
      .prepare(`SELECT * FROM entities WHERE ${where.join(" AND ")} ORDER BY completed_at DESC LIMIT ? OFFSET ?`)
      .all(...params, Math.max(1, Math.min(2000, limit)), Math.max(0, offset));
    return rows.map(rowToCheckEntity);
  }

  trashList(userId) {
    const rows = this.db
      .prepare(
        `SELECT id, type, project_id, modified_at, data FROM entities
         WHERE user_id = ? AND deleted = 1 AND deleted_forever = 0
         ORDER BY modified_at DESC LIMIT 5000`,
      )
      .all(userId);
    return rows.map((row) => {
      const entity = rowToEntity(row);
      delete entity.etag;
      delete entity.deletedForever;
      entity.type = row.type;
      if (!entity.projectId && row.project_id) entity.projectId = row.project_id;
      return entity;
    });
  }

  emptyTrash(userId) {
    const rows = this._trashRows(userId, this.db
      .prepare("SELECT id, type FROM entities WHERE user_id = ? AND deleted = 1 AND deleted_forever = 0")
      .all(userId));
    if (!rows.length) return { count: 0, checkPoint: currentSeq(this.db, userId) };
    let checkpoint = 0;
    tx(this.db, () => {
      for (const row of rows) {
        const seq = nextSeq(this.db, userId);
        this.db
          .prepare("UPDATE entities SET deleted_forever = 1, seq = ?, modified_at = ? WHERE user_id = ? AND type = ? AND id = ?")
          .run(seq, Date.now(), userId, row.type, row.id);
        checkpoint = seq;
      }
    });
    if (this.onChange) {
      this.onChange(
        userId,
        rows.map((r) => ({ type: r.type, id: r.id, op: "deleteForever" })),
        checkpoint,
      );
    }
    return { count: rows.length, checkPoint: checkpoint };
  }

  purgeTrashOlderThan(userId, days) {
    const cutoff = Date.now() - days * 24 * 60 * 60_000;
    const rows = this._trashRows(userId, this.db
      .prepare("SELECT id, type FROM entities WHERE user_id = ? AND deleted = 1 AND deleted_forever = 0 AND modified_at < ?")
      .all(userId, cutoff));
    if (!rows.length) return 0;
    tx(this.db, () => {
      for (const row of rows) {
        const seq = nextSeq(this.db, userId);
        this.db
          .prepare("UPDATE entities SET deleted_forever = 1, seq = ? WHERE user_id = ? AND type = ? AND id = ?")
          .run(seq, userId, row.type, row.id);
      }
    });
    return rows.length;
  }

  orderOfProject(userId, projectId) {
    const rows = this.db
      .prepare(
        `SELECT id FROM entities WHERE user_id = ? AND type = 'task' AND project_id = ?
         AND deleted = 0 AND deleted_forever = 0
         ORDER BY COALESCE(sort_order, 1e18) ASC, created_at ASC`,
      )
      .all(userId, String(projectId));
    return rows.map((r) => r.id);
  }

  inboxId(userId) {
    const user = getUserById(this.db, userId);
    return user?.inbox_id || this.ensureInbox(userId);
  }

  /* 将任务移动到另一个清单并排在指定位置；用于看板/清单拖拽 */
  moveTask(userId, taskId, { projectId, beforeId = null, sortOrder = null }) {
    const task = this.get(userId, "task", taskId);
    if (!task) throw notFound("任务不存在");
    const inbox = this.ensureInbox(userId);
    const target = projectId ? String(projectId) : inbox;
    if (target !== inbox && !this.get(userId, "project", target)) throw badRequest("目标清单不存在");
    let order = sortOrder;
    if (order == null) {
      const current = this.orderOfProject(userId, target).filter((id) => id !== taskId);
      let index = current.length;
      if (beforeId) {
        const at = current.indexOf(String(beforeId));
        if (at >= 0) index = at;
      }
      order = index === 0 ? 0 : index * 1000;
      if (index === 0 && current.length) order = -1000;
      const updated = this.upsert(userId, "task", { ...task, projectId: target, sortOrder: order }, { silent: true });
      const following = current.slice(index);
      following.forEach((id, i) => this._reorderTask(userId, id, (index + i + 1) * 1000));
      return { ...updated.entity, etag: updated.etag };
    }
    const updated = this.upsert(userId, "task", { ...task, projectId: target, sortOrder: order }, { silent: true });
    return { ...updated.entity, etag: updated.etag };
  }

  _reorderTask(userId, id, sortOrder) {
    const row = getRow(this.db, userId, "task", String(id));
    if (!row) return null;
    let data;
    try {
      data = JSON.parse(row.data);
    } catch {
      return null;
    }
    const at = Date.now();
    data.sortOrder = sortOrder;
    data.modifiedTime = at;
    const etag = makeEtag(data);
    const seq = nextSeq(this.db, userId);
    this.db
      .prepare(
        `UPDATE entities SET data = ?, etag = ?, sort_order = ?, seq = ?, modified_at = ?
         WHERE user_id = ? AND type = 'task' AND id = ?`,
      )
      .run(serializeData(data), etag, sortOrder, seq, at, userId, String(id));
    return { id: String(id), etag, seq };
  }
}

export function createEntityStore(db, options) {
  return new EntityStore(db, options);
}
