// What the home apps call, from inside the cluster (ADR 0010). They use @homeportal/client, never these directly.

import { AppKey } from "@homeportal/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readBody } from "../lib/input.js";
import { log } from "../lib/logger.js";
import { checkAccess, familyList, readSession } from "../services/check.js";
import { lockFor } from "../services/confirm.js";

export const internalRoutes = new Hono()
  // The person's portal cookie comes along as this request's own Cookie header.
  // `confirmAfterIdleMinutes`: the app asks for the password again after this long unused (ADR 0013).
  .post("/check", async (c) => {
    const { app, confirmAfterIdleMinutes } = await readBody(
      c,
      z.object({
        app: AppKey,
        confirmAfterIdleMinutes: z
          .number()
          .int()
          .min(1)
          .max(24 * 60)
          .optional(),
      }),
    );
    const result = await checkAccess(c.req.raw.headers, app, confirmAfterIdleMinutes);
    if (result.status === "unknown_app") {
      log.warn({ event: "check.unknown_app", app }, "an app that isn't registered asked");
      return c.json({ error: `${app} isn't registered in the portal.` }, 404);
    }
    return c.json(result);
  })

  // An app's Lock button: its next check asks for the password again. Nothing to lock when signed out.
  .post("/lock", async (c) => {
    const { app } = await readBody(c, z.object({ app: AppKey }));
    const session = await readSession(c.req.raw.headers);
    if (session) {
      await lockFor(session.sessionId, app);
      log.info({ event: "app.locked", app, person_id: session.person.id }, "an app was locked");
    }
    return c.json({ ok: true });
  })

  .get("/family", async (c) => {
    const secret = /^Bearer (hps_[A-Za-z0-9_-]{43})$/.exec(
      c.req.header("authorization") ?? "",
    )?.[1];
    const people = secret ? await familyList(secret) : null;
    if (!people) {
      log.warn({ event: "family.refused" }, "family list refused: wrong app secret");
      return c.json({ error: "Wrong app secret." }, 401);
    }
    return c.json({ people });
  });
