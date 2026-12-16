import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, db } from "./db/index.js";
import { migrateOnBoot } from "./db/migrate.js";
import { log } from "./lib/logger.js";
import { pruneSessions } from "./services/session-life.js";
import { pruneSignInLog } from "./services/sign-in.js";

// ★ A crash is one JSON line at `fatal`, not a stack printed across dozens of Loki entries. Exit either way: state
// after an uncaught error is unknown, and k8s restarts the pod.
process.on("uncaughtException", (err) => {
  log.fatal({ event: "process.crash", kind: "uncaughtException", err }, "process crashed");
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  log.fatal({ event: "process.crash", kind: "unhandledRejection", err }, "process crashed");
  process.exit(1);
});

if (!config.databaseUrl) {
  log.fatal({ event: "config.error" }, "DATABASE_URL is required");
  process.exit(1);
}
// Sessions are signed with it. Without it Better Auth would use a default secret: refuse to start.
if (!config.betterAuthSecret) {
  log.fatal({ event: "config.error" }, "BETTER_AUTH_SECRET is required");
  process.exit(1);
}

// Boot work runs before the port opens, so an unreachable DB is one `server.boot_failed` line and a restart.
try {
  await migrateOnBoot(db);
} catch (err) {
  log.fatal({ event: "server.boot_failed", err }, "boot failed");
  process.exit(1);
}

async function prune() {
  try {
    log.info({ event: "sign_in_log.pruned", rows: await pruneSignInLog() }, "old sign-ins removed");
  } catch (err) {
    log.error({ event: "sign_in_log.prune_failed", err }, "couldn't remove old sign-ins");
  }
  try {
    log.info({ event: "sessions.pruned", rows: await pruneSessions() }, "ended sessions removed");
  } catch (err) {
    log.error({ event: "sessions.prune_failed", err }, "couldn't remove ended sessions");
  }
}
void prune();
setInterval(prune, 24 * 60 * 60 * 1000).unref();

const server = serve({ fetch: createApp().fetch, port: config.apiPort }, (info) => {
  log.info(
    {
      event: "server.start",
      port: info.port,
      web_url: config.webUrl,
      cookie_domain: config.cookieDomain,
    },
    "api server listening",
  );
});

/**
 * Graceful stop: stop taking requests, close the DB pool, exit.
 * ⚠️ Only reachable because the container runs `node` directly, not `pnpm … start`.
 */
let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ event: "server.shutdown", signal }, "shutting down");
  setTimeout(() => process.exit(0), 10_000).unref();
  server.close(async () => {
    await closeDb();
    log.info({ event: "server.stopped" }, "shut down cleanly");
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
