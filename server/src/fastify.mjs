import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import { config } from "./config.mjs";
import { authenticate } from "./auth.mjs";
import { HttpError, log, unauthorized } from "./util.mjs";

const JSON_BODY_LIMIT = config.maxBodyBytes;
const ATTACHMENT_BODY_LIMIT = config.attachmentMaxBytes;

function registerBodyParsers(app) {
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string", bodyLimit: JSON_BODY_LIMIT },
    (req, body, done) => {
      if (!body || !String(body).trim()) return done(null, {});
      try {
        done(null, JSON.parse(String(body)));
      } catch {
        done(new HttpError(400, "bad_request", "请求体不是合法 JSON"));
      }
    },
  );
  /* 附件上传是原始字节；其余非 JSON 内容也按 Buffer 接收，路由自行校验。
     移除内置 text/plain 解析器，避免非 UTF-8 字节被按字符串解码后损坏。 */
  try {
    app.removeContentTypeParser("text/plain");
  } catch {
    /* 版本差异：没有内置解析器时忽略 */
  }
  app.addContentTypeParser(
    "*",
    { parseAs: "buffer", bodyLimit: ATTACHMENT_BODY_LIMIT },
    (req, body, done) => {
      req.rawBody = body;
      done(null, body);
    },
  );
}

function registerAuthHook(app, db) {
  app.decorateRequest("user", null);
  app.addHook("onRequest", async (request) => {
    if (request.method === "OPTIONS") return;
    const cfg = request.routeOptions?.config || {};
    let user = null;
    if (!cfg.public) {
      user = authenticate(db, request);
      if (!user) throw unauthorized();
    } else if (cfg.optionalAuth) {
      user = authenticate(db, request);
    }
    request.user = user;
  });
}

function buildHandler(route, db, deps) {
  return async function handler(request, reply) {
    request.bodyParsedByFastify = true;
    const ctx = {
      req: request,
      reply,
      res: reply.raw,
      url: new URL(request.raw.url || request.url, "http://localhost"),
      params: request.params || {},
      user: request.user,
      db,
      ...deps,
      ip: request.ip,
      requestId: request.id,
      json(body, status = 200, headers = {}) {
        reply.code(status).headers(headers || {}).send(body);
      },
    };
    const result = await route.handler(ctx);
    if (!reply.sent && !reply.raw.headersSent && result !== undefined) {
      if (result && typeof result === "object" && "__response" in result) {
        reply.code(result.status || 200).headers(result.headers || {}).send(result.body);
      } else {
        reply.send(result);
      }
    }
  };
}

function registerRoutes(app, router, db, deps) {
  for (const route of router.routes) {
    const options = {
      method: route.method,
      url: route.path,
      config: { public: route.public, optionalAuth: route.optionalAuth },
      handler: buildHandler(route, db, deps),
    };
    if (route.method === "POST" && route.path === "/api/v2/attachment") {
      options.bodyLimit = ATTACHMENT_BODY_LIMIT;
    }
    app.route(options);
  }
}

function errorInfo(err) {
  if (err instanceof HttpError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }
  const rawStatus = Number(err.statusCode || err.status || 0);
  const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  let code = "internal_error";
  let message = "服务器内部错误";
  if (status === 400) {
    code = "bad_request";
    message = err.message || "请求参数不正确";
  } else if (status === 413) {
    code = "payload_too_large";
    message = "请求体超过限制";
  } else if (status === 415) {
    code = "unsupported_media_type";
    message = "不支持的内容类型";
  } else if (status === 429) {
    code = "too_many_requests";
    message = err.message || "请求过于频繁";
  }
  return { status, code, message };
}

export async function createFastifyApp({ router, db, deps = {}, logger = true }) {
  const app = Fastify({
    logger: logger === false ? false : { level: config.logLevel },
    logController: new Fastify.LogController({ disableRequestLogging: config.logLevel !== "debug" }),
    bodyLimit: JSON_BODY_LIMIT,
    routerOptions: { ignoreTrailingSlash: true, maxParamLength: 200 },
    trustProxy: config.trustProxy,
    forceCloseConnections: true,
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(cors, {
    origin: config.corsOrigin === "*" ? true : config.corsOrigin.split(",").map((s) => s.trim()).filter(Boolean),
    credentials: config.corsOrigin !== "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
    allowedHeaders: [
      "Authorization", "Content-Type", "X-Auth-Token", "X-Access-Token", "X-Admin-Token",
      "X-Device-Id", "X-Device-Name", "X-Platform", "If-Match", "If-None-Match", "X-Request-Id",
    ],
    exposedHeaders: ["ETag", "X-Checkpoint", "Content-Disposition", "X-Request-Id"],
    maxAge: 86400,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });

  registerBodyParsers(app);
  registerAuthHook(app, db);
  registerRoutes(app, router, db, deps);

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Request-Id", request.id);
    return payload;
  });

  app.setErrorHandler((err, request, reply) => {
    if (reply.sent || reply.raw.headersSent) return;
    const info = errorInfo(err);
    if (info.status >= 500) log("error", err?.stack || err);
    reply.code(info.status).send({
      error: info.code,
      code: info.code,
      message: info.message,
      ...(info.details ? { details: info.details } : {}),
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: "not_found", code: "not_found", message: "接口不存在" });
  });

  return app;
}
