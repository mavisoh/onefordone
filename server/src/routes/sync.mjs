import { normalizeType, SYNCABLE_TYPES } from "../entities.mjs";
import { readJson } from "../http.mjs";
import { badRequest, notFound } from "../util.mjs";

/*
 * 同步协议（增量同步思路）：
 *   GET  /api/v3/batch/check/{point}?lastVersion=N  → 增量快照
 *   POST /api/v2/batch/{type}                       → SyncTaskBean 形状的批量写
 *   POST /api/v2/batch                              → { changes: [{type,op,id,data,etag}] }
 * 每个实体有 etag，可选的 etag 不匹配会逐条报错而不会覆盖其他设备的数据。
 */
export function registerSyncRoutes(router, { db, store }) {
  const handleCheck = (ctx) => {
    const q = ctx.url.searchParams;
    const lastVersion = Number(q.get("lastVersion") ?? q.get("lastversion") ?? q.get("since") ?? 0) || 0;
    const limit = Number(q.get("limit") ?? 5000) || 5000;
    const data = store.check(ctx.user.id, Math.max(0, lastVersion), {
      limit,
      point: ctx.params.point || q.get("point") || "",
    });
    ctx.res.setHeader("X-Checkpoint", String(data.checkPoint));
    return data;
  };

  router.get("/api/v3/batch/check/:point", handleCheck);
  router.get("/api/v3/batch/check", handleCheck);

  router.post("/api/v2/batch", async (ctx) => {
    const body = await readJson(ctx.req);
    const defaultType = body && typeof body === "object" && !Array.isArray(body) ? normalizeType(body.type || "") : "";
    if (defaultType && !SYNCABLE_TYPES.includes(defaultType)) throw badRequest(`不支持的数据类型：${body.type}`);
    const result = store.applyBatch(ctx.user.id, body, defaultType);
    return result;
  });

  router.post("/api/v2/batch/:type", async (ctx) => {
    const type = normalizeType(ctx.params.type);
    if (!SYNCABLE_TYPES.includes(type)) throw notFound(`不支持的数据类型：${ctx.params.type}`);
    const body = await readJson(ctx.req);
    const result = store.applyBatch(ctx.user.id, body, type);
    return result;
  });

  return router;
}
