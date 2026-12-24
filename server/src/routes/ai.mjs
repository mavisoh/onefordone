import { readJson } from "../http.mjs";
import { requireAdmin } from "./admin.mjs";
import { badRequest } from "../util.mjs";

export function registerAiRoutes(router, { ai }) {
  router.post("/api/v2/ai/chat", async (ctx) => {
    const body = (await readJson(ctx.req)) || {};
    return ai.chat(ctx.user.id, body);
  });

  router.get("/api/v2/ai/status", (ctx) => {
    const providers = ai.providers();
    return {
      configured: providers.length > 0,
      providers: providers.length,
      models: providers.map((p) => ({ name: p.name, model: p.model })),
    };
  });

  router.get("/api/v2/ai/proposals/:id", (ctx) => ai.getProposal(ctx.user.id, ctx.params.id));

  router.post("/api/v2/ai/proposals/:id/execute", (ctx) => ai.executeProposal(ctx.user.id, ctx.params.id));

  router.post("/api/v2/ai/proposals/:id/cancel", (ctx) => ai.cancelProposal(ctx.user.id, ctx.params.id));

  return router;
}

export function registerAiAdminRoutes(router, { ai, adminToken }) {
  const guard = (ctx) => requireAdmin(ctx, adminToken);

  router.get("/api/admin/ai/providers", (ctx) => {
    guard(ctx);
    return { providers: ai.listProviders(), enabled: !!adminToken };
  }, { public: true });

  router.post("/api/admin/ai/providers", async (ctx) => {
    guard(ctx);
    const body = (await readJson(ctx.req)) || {};
    return { provider: ai.createProvider(body) };
  }, { public: true });

  router.patch("/api/admin/ai/providers/:id", async (ctx) => {
    guard(ctx);
    const body = (await readJson(ctx.req)) || {};
    return { provider: ai.updateProvider(ctx.params.id, body) };
  }, { public: true });

  router.delete("/api/admin/ai/providers/:id", (ctx) => {
    guard(ctx);
    return ai.deleteProvider(ctx.params.id);
  }, { public: true });

  router.post("/api/admin/ai/providers/:id/test", async (ctx) => {
    guard(ctx);
    try {
      return await ai.testProvider(ctx.params.id);
    } catch (err) {
      throw badRequest(`连接失败：${err.message || err}`);
    }
  }, { public: true });

  return router;
}
