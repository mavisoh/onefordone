import { createServer } from "./server.mjs";
import { config } from "./config.mjs";
import { log } from "./util.mjs";

const app = await createServer();
log("info", `onefordone-server ${config.version} listening on ${app.url} (data: ${app.dataDir})`);

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log("info", `received ${signal}, shutting down`);
  try {
    await app.close();
    process.exit(0);
  } catch (err) {
    log("error", "shutdown failed", err);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => {
  log("error", "unhandled rejection", err);
});
