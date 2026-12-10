// What the home apps call, from inside the cluster (ADR 0010). They use @homeportal/client, never these directly.

import { AppKey } from "@homeportal/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readBody } from "../lib/input.js";
import { log } from "../lib/logger.js";
import { checkAccess, familyList } from "../services/check.js";

export const internalRoutes = new Hono()
  // The person's portal cookie comes along as this request's own Cookie header.
  .post("/check", async (c) => {
    const { app } = await readBody(c, z.object({ app: AppKey }));
    const result = await checkAccess(c.req.raw.headers, app);
    if (result.status === "unknown_app") {
      log.warn({ event: "check.unknown_app", app }, "an app that isn't registered asked");
      return c.json({ error: `${app} isn't registered in the portal.` }, 404);
    }
    return c.json(result);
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
