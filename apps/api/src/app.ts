import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { config } from "./config.js";
import { requestLogger } from "./middleware/logger.js";
import { type Env, ownOriginOnly, signedIn } from "./middleware/session.js";
import { accountRoutes } from "./routes/account.js";
import { adminRoutes } from "./routes/admin.js";
import { internalRoutes } from "./routes/internal.js";
import { oidcRoutes } from "./routes/oidc.js";
import { Refused } from "./services/people.js";

export function createApp() {
  const app = new Hono<Env>();

  // One `http.request` line per request; `req_id` on every line inside it.
  app.use("*", requestLogger);

  // An expected refusal says why. Anything else is the house's flat `{ error }` and a 500; it isn't logged here,
  // because the request line already carries `err`.
  app.onError((err, c) => {
    if (err instanceof Refused) return c.json({ error: err.message }, err.status);
    if (err instanceof HTTPException) return err.getResponse();
    return c.json({ error: "Something went wrong in the portal." }, 500);
  });
  app.notFound((c) => c.json({ error: "Not found" }, 404));

  app.get("/health", (c) => c.json({ status: "ok" }));

  // Answers depend on who asks, so nothing may keep a copy.
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });
  app.use("*", bodyLimit({ maxSize: 64 * 1024 }));

  app.route("/internal", internalRoutes);

  // OpenID Connect for Argo CD and Grafana (ADR 0014). Before the /api middleware below: the apps' servers call it,
  // and the browser reaches authorize from their sites.
  app.route("/api/oidc", oidcRoutes);

  app.use("/api/*", cors({ origin: config.webUrl, credentials: true }));
  app.use("/api/*", ownOriginOnly);
  app.use("/api/*", signedIn);
  app.route("/api", accountRoutes);
  app.route("/api/admin", adminRoutes);

  return app;
}
