import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { config, paths } from "../config.mjs";
import { readBodyBuffer } from "../http.mjs";
import { HttpError, badRequest, notFound, uid } from "../util.mjs";

function safeFileName(raw) {
  const base = path.basename(String(raw || "file")).replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim();
  return (base || "file").slice(0, 200);
}

function attachmentView(row) {
  return {
    id: row.id,
    fileName: row.file_name,
    contentType: row.content_type,
    size: row.size,
    sha256: row.sha256,
    kind: row.kind,
    entityType: row.entity_type,
    entityId: row.entity_id,
    createdTime: row.created_at,
    url: `/api/v2/attachment/${row.id}`,
  };
}

export function registerAttachmentRoutes(router, { db, store, attachmentsDir = paths.attachments }) {
  router.post("/api/v2/attachment", async (ctx) => {
    const q = ctx.url.searchParams;
    const fileName = safeFileName(q.get("name") || q.get("fileName") || "file");
    const entityType = q.get("entityType") || "";
    const entityId = q.get("entityId") || "";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const usedToday = Number(
      db.prepare("SELECT COUNT(*) AS n FROM attachments WHERE user_id = ? AND created_at >= ?").get(ctx.user.id, today.getTime()).n,
    );
    if (usedToday >= config.attachmentDailyLimit) {
      throw new HttpError(429, "attachment_limit", "今日上传附件数量已达上限");
    }

    const buf = await readBodyBuffer(ctx.req, config.attachmentMaxBytes);
    if (!buf.length) throw badRequest("附件内容为空");
    const contentType = String(ctx.req.headers["content-type"] || "application/octet-stream").split(";")[0].trim().slice(0, 120);
    const kind = q.get("kind") || (contentType.startsWith("image/") ? "image" : contentType.startsWith("audio/") ? "audio" : "file");
    const id = uid("att");
    const dir = path.join(attachmentsDir, ctx.user.id);
    await fsp.mkdir(dir, { recursive: true });
    const storagePath = path.join(dir, id);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    await fsp.writeFile(storagePath, buf, { mode: 0o600 });
    const at = Date.now();
    db.prepare(
      `INSERT INTO attachments(id, user_id, entity_type, entity_id, file_name, content_type, size, sha256, storage_path, kind, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, ctx.user.id, String(entityType).slice(0, 30), String(entityId).slice(0, 128), fileName, contentType, buf.length, sha256, storagePath, kind, at);

    const row = db.prepare("SELECT * FROM attachments WHERE id = ?").get(id);
    const view = attachmentView(row);

    if (entityType === "task" && entityId) {
      try {
        const task = store.get(ctx.user.id, "task", entityId);
        if (task) {
          const list = Array.isArray(task.attachments) ? task.attachments.slice(0, 200) : [];
          list.push({
            id,
            name: fileName,
            fileName,
            size: buf.length,
            type: contentType,
            contentType,
            kind,
            url: view.url,
            createdTime: at,
          });
          store.upsert(ctx.user.id, "task", { ...task, attachments: list });
        }
      } catch {
        /* 附件已保存，任务关联失败不影响上传结果 */
      }
    }
    return view;
  });

  router.get("/api/v2/attachment", (ctx) => {
    const entityType = ctx.url.searchParams.get("entityType");
    const entityId = ctx.url.searchParams.get("entityId");
    const where = ["user_id = ?", "deleted = 0"];
    const params = [ctx.user.id];
    if (entityType) {
      where.push("entity_type = ?");
      params.push(entityType);
    }
    if (entityId) {
      where.push("entity_id = ?");
      params.push(entityId);
    }
    const rows = db
      .prepare(`SELECT * FROM attachments WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 1000`)
      .all(...params);
    return { items: rows.map(attachmentView), count: rows.length };
  });

  router.get("/api/v2/attachment/:id", (ctx) => {
    const row = db.prepare("SELECT * FROM attachments WHERE id = ? AND user_id = ? AND deleted = 0").get(ctx.params.id, ctx.user.id);
    if (!row) throw notFound("附件不存在");
    let stat;
    try {
      stat = fs.statSync(row.storage_path);
    } catch {
      throw notFound("附件文件已丢失");
    }
    const disposition = ctx.url.searchParams.get("download") === "1" ? "attachment" : row.kind === "image" ? "inline" : "attachment";
    const encoded = encodeURIComponent(row.file_name);
    const ascii = row.file_name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    /* 文件流交给原始 socket；告诉 Fastify 不要再写响应 */
    if (ctx.reply) ctx.reply.hijack();
    ctx.res.writeHead(200, {
      "Content-Type": row.content_type,
      "Content-Length": stat.size,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      /* 手写 socket 响应绕过了 Fastify 的 CORS 钩子；桌面端 file:///WebView 需要它才能 fetch */
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Disposition, Content-Type, Content-Length",
      "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    });
    const stream = fs.createReadStream(row.storage_path);
    stream.on("error", () => {
      if (!ctx.res.writableEnded) ctx.res.end();
    });
    stream.pipe(ctx.res);
    return undefined;
  });

  router.delete("/api/v2/attachment/:id", async (ctx) => {
    const row = db.prepare("SELECT * FROM attachments WHERE id = ? AND user_id = ? AND deleted = 0").get(ctx.params.id, ctx.user.id);
    if (!row) throw notFound("附件不存在");
    db.prepare("UPDATE attachments SET deleted = 1 WHERE id = ?").run(row.id);
    await fsp.unlink(row.storage_path).catch(() => {});
    if (row.entity_type === "task" && row.entity_id) {
      try {
        const task = store.get(ctx.user.id, "task", row.entity_id);
        if (task && Array.isArray(task.attachments)) {
          store.upsert(ctx.user.id, "task", { ...task, attachments: task.attachments.filter((a) => a.id !== row.id) });
        }
      } catch {
        /* noop */
      }
    }
    return { ok: true, id: row.id };
  });

  return router;
}
