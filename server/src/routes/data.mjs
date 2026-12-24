import { normalizeType, SYNCABLE_TYPES } from "../entities.mjs";
import { readJson, response } from "../http.mjs";
import { currentSeq } from "../db.mjs";
import { advanceRepeat } from "../repeat.mjs";
import {
  badRequest,
  formatDateValue,
  notFound,
  parseDateValue,
  queryDate,
  toInt,
} from "../util.mjs";

function entityType(raw) {
  const type = normalizeType(raw);
  if (!SYNCABLE_TYPES.includes(type)) throw notFound(`不支持的数据类型：${raw}`);
  return type;
}

function dateMs(value) {
  const d = parseDateValue(value);
  return d ? d.getTime() : null;
}

function etagFrom(ctx, body) {
  const ifMatch = ctx.req.headers["if-match"];
  if (ifMatch) return String(ifMatch).replace(/^W\//, "").replace(/^"|"$/g, "");
  if (body && (body.etag || body._etag)) return String(body.etag || body._etag);
  return null;
}

export function registerDataRoutes(router, { db, store, teams }) {
  /* ---------- 任务检索 ---------- */

  router.get("/api/v2/task/search", (ctx) => {
    const q = ctx.url.searchParams;
    const keyword = q.get("q") ?? q.get("keyword") ?? q.get("text") ?? "";
    const items = store.search(ctx.user.id, keyword, {
      limit: toInt(q.get("limit"), 100),
      includeCompleted: q.get("includeCompleted") !== "0",
      projectId: q.get("projectId") || null,
    });
    return { items, count: items.length, keyword, checkPoint: currentSeq(db, ctx.user.id) };
  });

  router.get("/api/v2/task/completed", (ctx) => {
    const q = ctx.url.searchParams;
    const items = store.completed(ctx.user.id, {
      from: queryDate(q.get("from"), false) || 0,
      to: queryDate(q.get("to"), true) || Date.now(),
      projectId: q.get("projectId") || null,
      limit: toInt(q.get("limit"), 500),
      offset: toInt(q.get("offset"), 0),
    });
    return { items, count: items.length, checkPoint: currentSeq(db, ctx.user.id) };
  });

  /* ---------- 任务动作 ---------- */

  router.post("/api/v2/task/:id/move", async (ctx) => {
    const body = await readJson(ctx.req);
    const current = store.get(ctx.user.id, "task", ctx.params.id);
    if (current && current.teamId) throw badRequest("团队任务不能移动到个人清单");
    const result = store.moveTask(ctx.user.id, ctx.params.id, {
      projectId: body.projectId || null,
      beforeId: body.beforeId || null,
      sortOrder: body.sortOrder != null ? Number(body.sortOrder) : null,
    });
    return { ...result, checkPoint: currentSeq(db, ctx.user.id) };
  });

  router.post("/api/v2/task/:id/complete", async (ctx) => {
    const task = store.get(ctx.user.id, "task", ctx.params.id);
    if (!task) throw notFound("任务不存在");
    if (task.teamId && teams) {
      const result = teams.updateTask(ctx.user.id, task.teamId, task.id, { completed: true });
      const entity = store.get(ctx.user.id, "task", task.id);
      return { ...entity, etag: result.etag, repeated: false, nextDueDate: null, checkPoint: currentSeq(db, ctx.user.id) };
    }
    const now = Date.now();
    let patch = { ...task, status: 2, completedTime: new Date(now).toISOString(), lastCompletedTime: now };
    let advanced = null;
    if (task.repeatFlag) {
      const base = dateMs(task.repeatFirstDate) ?? dateMs(task.dueDate) ?? dateMs(task.createdTime) ?? now;
      const due = dateMs(task.dueDate) ?? base;
      const next = advanceRepeat(task.repeatFlag, base, due);
      if (next) {
        advanced = next;
        patch = {
          ...task,
          status: 0,
          completedTime: null,
          lastCompletedTime: now,
          completedCount: (Number(task.completedCount) || 0) + 1,
          repeatFirstDate: task.repeatFirstDate || task.dueDate || formatDateValue(base, !!task.isAllDay),
          dueDate: formatDateValue(next, !!task.isAllDay),
        };
      }
    }
    const result = store.upsert(ctx.user.id, "task", patch);
    return {
      ...result.entity,
      etag: result.etag,
      repeated: !!advanced,
      nextDueDate: advanced ? formatDateValue(advanced, !!task.isAllDay) : null,
      checkPoint: result.seq,
    };
  });

  router.post("/api/v2/task/:id/uncomplete", (ctx) => {
    const task = store.get(ctx.user.id, "task", ctx.params.id);
    if (!task) throw notFound("任务不存在");
    if (task.teamId && teams) {
      const result = teams.updateTask(ctx.user.id, task.teamId, task.id, { completed: false });
      const entity = store.get(ctx.user.id, "task", task.id);
      return { ...entity, etag: result.etag, checkPoint: currentSeq(db, ctx.user.id) };
    }
    const result = store.upsert(ctx.user.id, "task", {
      ...task,
      status: 0,
      completedTime: null,
    });
    return { ...result.entity, etag: result.etag, checkPoint: result.seq };
  });

  /* ---------- 回收站 ---------- */

  router.get("/api/v2/trash", (ctx) => {
    const items = store.trashList(ctx.user.id);
    const byType = {};
    for (const item of items) (byType[item.type || "task"] ||= []).push(item);
    return { items, byType, count: items.length, checkPoint: currentSeq(db, ctx.user.id) };
  });

  router.post("/api/v2/trash/restore", async (ctx) => {
    const body = await readJson(ctx.req);
    const entries = [];
    if (Array.isArray(body.items)) {
      for (const item of body.items) {
        if (item && item.id) entries.push({ type: item.type || body.type || "task", id: item.id });
      }
    } else if (Array.isArray(body.ids)) {
      for (const id of body.ids) entries.push({ type: body.type || "task", id });
    } else if (body.id) {
      entries.push({ type: body.type || "task", id: body.id });
    }
    if (!entries.length) throw badRequest("缺少要恢复的条目");
    const restored = [];
    const errors = [];
    for (const entry of entries) {
      try {
        const type = entityType(entry.type);
        const row = store.getRow(ctx.user.id, type, String(entry.id));
        let teamData = null;
        try { teamData = row ? JSON.parse(row.data) : null; } catch { teamData = null; }
        if (teamData && teamData.teamId && teams) {
          teams.handleClientChange(ctx.user.id, { type, id: String(entry.id), op: "restore" });
        } else {
          store.restore(ctx.user.id, type, String(entry.id));
        }
        restored.push({ type, id: String(entry.id) });
      } catch (err) {
        errors.push({ type: entry.type, id: entry.id, code: err.code || "error", message: err.message });
      }
    }
    return { restored, errors, checkPoint: currentSeq(db, ctx.user.id) };
  });

  router.post("/api/v2/trash/empty", (ctx) => {
    const result = store.emptyTrash(ctx.user.id);
    return { ...result };
  });

  /* ---------- 提醒拉取（离线补发） ---------- */
  router.get("/api/v2/reminder/pending", (ctx) => {
    const since = toInt(ctx.url.searchParams.get("since"), Date.now() - 24 * 60 * 60_000);
    const rows = db
      .prepare(
        `SELECT r.entity_type, r.entity_id, r.occurrence, r.title, r.created_at,
                e.data, e.deleted, e.deleted_forever
         FROM reminder_log r
         JOIN entities e
           ON e.user_id = r.user_id AND e.type = r.entity_type AND e.id = r.entity_id
         WHERE r.user_id = ? AND r.created_at > ? AND r.delivered_at IS NOT NULL
         ORDER BY r.created_at DESC LIMIT 200`,
      )
      .all(ctx.user.id, since);
    const reminders = [];
    for (const row of rows) {
      if (row.deleted || row.deleted_forever) continue;
      let task = null;
      try {
        task = JSON.parse(row.data);
        task.id = row.entity_id;
      } catch {
        task = null;
      }
      reminders.push({
        id: `${row.entity_type}:${row.entity_id}:${row.occurrence}`,
        type: row.entity_type,
        entityId: row.entity_id,
        occurrence: row.occurrence,
        title: row.title,
        createdAt: row.created_at,
        task,
      });
    }
    return { reminders, count: reminders.length, serverTime: Date.now() };
  });

  /* ---------- 清单相关 ---------- */

  router.get("/api/v2/project/:id/order", (ctx) => {
    const project = store.get(ctx.user.id, "project", ctx.params.id);
    if (!project) throw notFound("清单不存在");
    return { projectId: ctx.params.id, order: store.orderOfProject(ctx.user.id, ctx.params.id) };
  });

  router.get("/api/v2/project/:id/tasks", (ctx) => {
    const project = store.get(ctx.user.id, "project", ctx.params.id);
    if (!project) throw notFound("清单不存在");
    const q = ctx.url.searchParams;
    let items = store.list(ctx.user.id, "task", {
      projectId: ctx.params.id,
      limit: toInt(q.get("limit"), 5000),
      offset: toInt(q.get("offset"), 0),
    });
    if (q.get("completed") === "0") items = items.filter((t) => Number(t.status) !== 2);
    if (q.get("completed") === "1") items = items.filter((t) => Number(t.status) === 2);
    return {
      project,
      items,
      order: store.orderOfProject(ctx.user.id, ctx.params.id),
      checkPoint: currentSeq(db, ctx.user.id),
    };
  });

  /* ---------- 通用 REST ---------- */

  router.get("/api/v2/:type", (ctx) => {
    const type = entityType(ctx.params.type);
    const q = ctx.url.searchParams;
    const items = store.list(ctx.user.id, type, {
      projectId: q.get("projectId") || null,
      parentId: q.get("parentId") || null,
      includeDeleted: q.get("includeDeleted") === "1",
      sinceSeq: toInt(q.get("sinceSeq"), 0),
      limit: toInt(q.get("limit"), 1000),
      offset: toInt(q.get("offset"), 0),
      order: q.get("order") || "sort",
    });
    return { type, items, count: items.length, checkPoint: currentSeq(db, ctx.user.id) };
  });

  router.post("/api/v2/:type", async (ctx) => {
    const type = entityType(ctx.params.type);
    const body = await readJson(ctx.req);
    if (body && (Array.isArray(body.add) || Array.isArray(body.update) || Array.isArray(body.changes))) {
      return store.applyBatch(ctx.user.id, body, type);
    }
    if (type === "task" && teams) {
      const handled = teams.handleClientChange(ctx.user.id, { type, id: body?.id, op: "add", data: body });
      if (handled) {
        const entity = store.get(ctx.user.id, type, handled.id);
        return response({ ...entity, etag: handled.etag }, 201, { ETag: `"${handled.etag}"` });
      }
    }
    const result = store.upsert(ctx.user.id, type, body, { op: "add" });
    return response({ ...result.entity, etag: result.etag }, 201, { ETag: `"${result.etag}"` });
  });

  router.get("/api/v2/:type/:id", (ctx) => {
    const type = entityType(ctx.params.type);
    const entity = store.get(ctx.user.id, type, ctx.params.id);
    if (!entity) throw notFound("条目不存在");
    if (type === "task") {
      entity.children = store.list(ctx.user.id, "task", { parentId: ctx.params.id, limit: 1000 });
    }
    return entity;
  });

  const updateHandler = async (ctx) => {
    const type = entityType(ctx.params.type);
    const current = store.get(ctx.user.id, type, ctx.params.id);
    if (!current) throw notFound("条目不存在");
    const body = await readJson(ctx.req);
    if (body.id != null && String(body.id) !== String(ctx.params.id)) {
      throw badRequest("路径 id 与请求体 id 不一致");
    }
    const input = ctx.req.method === "PATCH" ? { ...current, ...body, id: ctx.params.id } : { ...body, id: ctx.params.id };
    if (current.teamId && teams) {
      const handled = teams.handleClientChange(ctx.user.id, { type, id: ctx.params.id, op: "update", data: input });
      const entity = store.get(ctx.user.id, type, ctx.params.id);
      return response({ ...entity, etag: handled?.etag || entity?.etag || "" }, 200, { ETag: `"${handled?.etag || entity?.etag || ""}"` });
    }
    const result = store.upsert(ctx.user.id, type, input, { expectedEtag: etagFrom(ctx, body) });
    return response({ ...result.entity, etag: result.etag }, 200, { ETag: `"${result.etag}"` });
  };
  router.put("/api/v2/:type/:id", updateHandler);
  router.patch("/api/v2/:type/:id", updateHandler);

  router.delete("/api/v2/:type/:id", (ctx) => {
    const type = entityType(ctx.params.type);
    const forever = /^(1|true|yes)$/i.test(ctx.url.searchParams.get("forever") || "");
    let current = store.get(ctx.user.id, type, ctx.params.id);
    if (!current) {
      /* 回收站里的副本不会被 store.get 返回；永久删除也要能识别 teamId 并交给团队权限校验 */
      const row = store.getRow(ctx.user.id, type, ctx.params.id);
      if (row) {
        try { current = JSON.parse(row.data); } catch { current = null; }
      }
    }
    if (current && current.teamId && teams) {
      teams.handleClientChange(ctx.user.id, { type, id: ctx.params.id, op: forever ? "deleteForever" : "trash" });
    } else if (forever) store.deleteForever(ctx.user.id, type, ctx.params.id);
    else store.trash(ctx.user.id, type, ctx.params.id);
    return { ok: true, id: ctx.params.id, type, forever, checkPoint: currentSeq(db, ctx.user.id) };
  });

  return router;
}
