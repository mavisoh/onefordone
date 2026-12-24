import fs from "node:fs";
import path from "node:path";
import { config, paths } from "./config.mjs";
import { closeDatabase, openDatabase } from "./db.mjs";
import { createEntityStore } from "./entities.mjs";
import { createTeamService } from "./teams.mjs";
import { createAiService } from "./ai.mjs";
import { configureSecrets } from "./secretbox.mjs";
import { createFastifyApp } from "./fastify.mjs";
import { Router } from "./http.mjs";
import { createReminderScheduler } from "./reminders.mjs";
import { WsHub, attachWebSocket } from "./ws.mjs";
import { registerAttachmentRoutes } from "./routes/attachments.mjs";
import { registerAuthRoutes } from "./routes/auth.mjs";
import { registerDataRoutes } from "./routes/data.mjs";
import { registerStatsRoutes } from "./routes/stats.mjs";
import { registerSyncRoutes } from "./routes/sync.mjs";
import { registerAdminRoutes } from "./routes/admin.mjs";
import { registerAiRoutes, registerAiAdminRoutes } from "./routes/ai.mjs";
import { registerTeamRoutes } from "./routes/teams.mjs";
import { cleanupRateLimits, log } from "./util.mjs";
import { cleanupTokens } from "./auth.mjs";

export async function createServer(options = {}) {
  const dataDir = options.dataDir || config.dataDir;
  const host = options.host ?? config.host;
  const port = options.port ?? config.port;
  const attachmentsDir = path.join(dataDir, "attachments");
  fs.mkdirSync(attachmentsDir, { recursive: true });

  configureSecrets(dataDir);
  /* 改名前数据库为 dida.db，首次启动自动改名迁移（连同 WAL/SHM） */
  for (const suffix of ["", "-wal", "-shm"]) {
    const legacyDb = path.join(dataDir, "dida.db" + suffix);
    const dbFile = path.join(dataDir, "onefordone.db" + suffix);
    if (!fs.existsSync(dbFile) && fs.existsSync(legacyDb)) fs.renameSync(legacyDb, dbFile);
  }
  const db = openDatabase(path.join(dataDir, "onefordone.db"));
  const hub = new WsHub();
  const store = createEntityStore(db, {
    onChange(userId, changes, checkPoint) {
      try {
        hub.broadcastSync(userId, changes, checkPoint);
      } catch (err) {
        log("warn", "sync broadcast failed", err.message);
      }
    },
  });

  const teams = createTeamService(db, store);
  store.setTeamRouter((userId, op) => teams.handleClientChange(userId, op));
  store.setTrashGuard((userId, type, id) => teams.isActiveTeamEntity(userId, type, id));
  const ai = createAiService(db, store, teams, { fetchImpl: options.aiFetch });
  ai.ensureBootstrapProvider();

  const adminToken = options.adminToken ?? config.adminToken;
  const router = new Router();
  registerAdminRoutes(router, { db, store, hub, adminToken, dataDir });
  registerAiAdminRoutes(router, { ai, adminToken });
  registerAuthRoutes(router, { db, store });
  registerSyncRoutes(router, { db, store });
  registerTeamRoutes(router, { db, teams });
  registerAiRoutes(router, { ai });
  registerAttachmentRoutes(router, { db, store, attachmentsDir });
  registerStatsRoutes(router, { db, store });
  registerDataRoutes(router, { db, store, teams });

  const app = await createFastifyApp({
    router,
    db,
    deps: { store, hub },
    logger: options.logger ?? true,
  });
  const server = app.server;
  server.requestTimeout = 120_000;
  server.headersTimeout = 30_000;
  server.keepAliveTimeout = 65_000;

  const ws = attachWebSocket(server, { db, store, hub });
  const scheduler = createReminderScheduler(db, {
    store,
    hub,
    intervalMs: options.reminderIntervalMs || config.reminderIntervalMs,
  });
  if (options.startScheduler !== false) scheduler.start();

  const maintenance = setInterval(() => {
    try {
      cleanupTokens(db);
      cleanupRateLimits();
      db.exec("PRAGMA optimize");
    } catch (err) {
      log("warn", "maintenance failed", err.message);
    }
  }, 6 * 60 * 60_000);
  maintenance.unref?.();

  try {
    await app.listen({ host, port });
  } catch (err) {
    await app.close().catch(() => {});
    closeDatabase(db);
    throw err;
  }
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    clearInterval(maintenance);
    if (scheduler) scheduler.stop();
    ws.close();
    await app.close();
    closeDatabase(db);
  };

  return {
    app,
    server,
    db,
    store,
    teams,
    ai,
    hub,
    scheduler,
    ws,
    dataDir,
    attachmentsDir,
    host,
    port: actualPort,
    url: `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${actualPort}`,
    close,
  };
}

export { paths };
