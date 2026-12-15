// Signing in and out, the first admin, password links, and the signed-in person's own page.

import {
  ChangePasswordInput,
  ConfirmInput,
  PasswordLinkToken,
  SetPasswordInput,
  SetupInput,
  SignInInput,
} from "@homeportal/shared";
import { count, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { auth } from "../auth.js";
import { db } from "../db/index.js";
import { accounts, users } from "../db/schema.js";
import { readBody } from "../lib/input.js";
import { log } from "../lib/logger.js";
import type { Env } from "../middleware/session.js";
import { homeFor, returnTarget } from "../services/apps.js";
import { canOpen } from "../services/check.js";
import { confirmFor } from "../services/confirm.js";
import { appSignOuts, isOidcApp, oidcProvider } from "../services/oidc.js";
import { findPasswordLink, insertPerson, Refused } from "../services/people.js";
import {
  changePassword,
  confirmPassword,
  type PasswordOutcome,
  signIn,
  WINDOW_MINUTES,
} from "../services/sign-in.js";

const LIMITED = `Too many wrong passwords. Wait ${WINDOW_MINUTES} minutes, or ask a portal admin for a new password link.`;

/** The session goes to the browser as an HttpOnly cookie only: Better Auth's body, which repeats it, isn't passed on. */
function answer(c: Context, outcome: PasswordOutcome, wrong: string) {
  switch (outcome.result) {
    case "ok":
      for (const cookie of outcome.setCookie) c.header("set-cookie", cookie, { append: true });
      return c.json({ ok: true });
    case "wrong":
      return c.json({ error: wrong }, 400);
    case "paused":
      return c.json({ error: "Your account is paused. Ask a portal admin." }, 403);
    case "limited":
      return c.json({ error: LIMITED }, 429);
  }
}

const WRONG_SIGN_IN = "That email and password don't match.";
const DEAD_LINK = "This link was already used or is too old. Ask a portal admin for a new one.";

export const accountRoutes = new Hono<Env>()
  .get("/public/setup-state", async (c) => {
    const [row] = await db.select({ n: count() }).from(users);
    return c.json({ needsAdmin: (row?.n ?? 0) === 0 });
  })

  // First run: whoever opens the portal first creates its admin. Closed for good once anyone exists.
  .post("/public/setup", async (c) => {
    const { name, email, password } = await readBody(c, SetupInput);
    const hash = await (await auth.$context).password.hash(password);
    await db.transaction(async (tx) => {
      // Two setups at once must not both find the table empty.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('homeportal.setup'))`);
      const [row] = await tx.select({ n: count() }).from(users);
      if ((row?.n ?? 0) > 0) throw new Refused("The portal already has its admin.", 409);
      const id = await insertPerson(tx, { name, email, isAdmin: true });
      await tx
        .insert(accounts)
        .values({ userId: id, accountId: id, providerId: "credential", password: hash });
      log.info({ event: "setup.done", person_id: id }, "the first admin was created");
    });
    return answer(c, await signIn({ email, password }, c.req.raw.headers), WRONG_SIGN_IN);
  })

  .post("/public/sign-in", async (c) =>
    answer(c, await signIn(await readBody(c, SignInInput), c.req.raw.headers), WRONG_SIGN_IN),
  )

  /** Where sign-in leads back to: only pages of registered apps. */
  .get("/public/return-target", async (c) =>
    c.json({ target: await returnTarget(c.req.query("url") ?? "") }),
  )

  .post("/public/password-link", async (c) => {
    const { token } = await readBody(c, z.object({ token: PasswordLinkToken }));
    const person = await findPasswordLink(token);
    if (!person) throw new Refused(DEAD_LINK, 404);
    return c.json({ name: person.name, email: person.email });
  })

  .post("/public/set-password", async (c) => {
    const { token, password } = await readBody(c, SetPasswordInput);
    const person = await findPasswordLink(token);
    if (!person) throw new Refused(DEAD_LINK, 404);
    try {
      await auth.api.resetPassword({ body: { token, newPassword: password } });
    } catch (err) {
      // Used by another tab in the meantime.
      if ((err as { body?: { code?: string } }).body?.code === "INVALID_TOKEN")
        throw new Refused(DEAD_LINK, 404);
      throw err;
    }
    log.info({ event: "password.set", person_id: person.id }, "a password was set from a link");
    const outcome = await signIn({ email: person.email, password }, c.req.raw.headers, {
      limited: false,
    });
    return answer(c, outcome, WRONG_SIGN_IN);
  })

  // Also answers which apps signed in to from this session to sign out of: the page calls their own sign-out
  // addresses from the browser, so they end now rather than within a minute (ADR 0016).
  .post("/sign-out", async (c) => {
    const p = await oidcProvider();
    const appSignOutUrls = p ? await appSignOuts(p, c.get("sessionId")) : [];
    const { headers } = await auth.api.signOut({ headers: c.req.raw.headers, returnHeaders: true });
    for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
    return c.json({ ok: true, appSignOuts: appSignOutUrls });
  })

  .get("/me", (c) => c.json(c.get("me")))

  .post("/me/password", async (c) => {
    const input = await readBody(c, ChangePasswordInput);
    const outcome = await changePassword(c.get("me").email, input, c.req.raw.headers);
    return answer(c, outcome, "That isn't your current password.");
  })

  .get("/home", async (c) => c.json(await homeFor(c.get("me"))))

  // The password asked again for an app (ADR 0013), only for an app this person can open.
  .post("/confirm", async (c) => {
    const { app, password } = await readBody(c, ConfirmInput);
    const me = c.get("me");
    // An app that signs in with OpenID Connect (ADR 0014) is a portal admin's.
    const allowed = (await canOpen(me.id, app)) || (me.isAdmin && (await isOidcApp(app)));
    if (!allowed) throw new Refused("You can't open this app.", 403);
    const outcome = await confirmPassword(me.email, app, password, c.req.raw.headers);
    if (outcome.result === "ok") await confirmFor(c.get("sessionId"), app);
    return answer(c, outcome, "That isn't your password.");
  });
