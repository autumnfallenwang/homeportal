// Admin screens: people, access, apps, defaults and the sign-in log. Portal admins only (ADR 0008).

import {
  CreateAppInput,
  CreatePersonInput,
  SetAccessInput,
  SetDefaultsInput,
  UpdateAppInput,
  UpdatePersonInput,
} from "@homeportal/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readBody } from "../lib/input.js";
import { log } from "../lib/logger.js";
import { adminOnly, type Env } from "../middleware/session.js";
import { createApp, createAppSecret, deleteApp, listApps, updateApp } from "../services/apps.js";
import {
  createPasswordLink,
  createPerson,
  getDefaults,
  listPeople,
  Refused,
  setAccess,
  setDefaults,
  updatePerson,
} from "../services/people.js";
import { listSignIns } from "../services/sign-in.js";

/** Who changed what, for Loki. The acting admin is on every line as `person_id` (middleware/session.ts). */
const changed = (event: string, fields: Record<string, unknown>) =>
  log.info({ event, ...fields }, "changed by an admin");

function personId(value: string): string {
  if (!z.uuid().safeParse(value).success) throw new Refused("There's no such person.", 404);
  return value;
}

export const adminRoutes = new Hono<Env>()
  .use(adminOnly)

  .get("/people", async (c) => c.json(await listPeople()))
  .post("/people", async (c) => {
    const person = await createPerson(await readBody(c, CreatePersonInput));
    changed("person.added", { target_id: person.id, access: person.access });
    return c.json(person, 201);
  })
  .patch("/people/:id", async (c) => {
    const id = personId(c.req.param("id"));
    const patch = await readBody(c, UpdatePersonInput);
    const person = await updatePerson(id, patch);
    changed("person.updated", {
      target_id: id,
      fields: Object.keys(patch),
      status: person.status,
      is_admin: person.isAdmin,
    });
    return c.json(person);
  })
  .put("/people/:id/access", async (c) => {
    const id = personId(c.req.param("id"));
    const person = await setAccess(id, (await readBody(c, SetAccessInput)).access);
    changed("access.updated", { target_id: id, access: person.access });
    return c.json(person);
  })
  .post("/people/:id/password-link", async (c) => {
    const id = personId(c.req.param("id"));
    const link = await createPasswordLink(id);
    changed("password_link.created", { target_id: id });
    return c.json(link, 201);
  })

  .get("/apps", async (c) => c.json(await listApps()))
  .post("/apps", async (c) => {
    const app = await createApp(await readBody(c, CreateAppInput));
    changed("app.added", { app: app.key });
    return c.json(app, 201);
  })
  .patch("/apps/:key", async (c) => {
    const patch = await readBody(c, UpdateAppInput);
    const app = await updateApp(c.req.param("key"), patch);
    changed("app.updated", { app: app.key, fields: Object.keys(patch) });
    return c.json(app);
  })
  .delete("/apps/:key", async (c) => {
    await deleteApp(c.req.param("key"));
    changed("app.removed", { app: c.req.param("key") });
    return c.body(null, 204);
  })
  .post("/apps/:key/secret", async (c) => {
    const secret = await createAppSecret(c.req.param("key"));
    changed("app.secret_created", { app: c.req.param("key") });
    return c.json({ secret }, 201);
  })

  .get("/defaults", async (c) => c.json(await getDefaults()))
  .put("/defaults", async (c) => {
    const { familyRole, access } = await readBody(c, SetDefaultsInput);
    await setDefaults(familyRole, access);
    changed("defaults.updated", { family_role: familyRole, access });
    return c.json(await getDefaults());
  })

  .get("/sign-ins", async (c) => c.json(await listSignIns()));
