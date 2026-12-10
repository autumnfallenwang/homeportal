// The way back in when the admin is locked out. Run it in the API pod:
//
//   kubectl -n homeportal exec deploy/homeportal-api -- node --import tsx src/scripts/reset-password.ts you@example.com
//
// It prints a one-time link to set a new password, ONCE and to this terminal only, never to the logs. Using the link
// signs that person out everywhere else.

import { eq } from "drizzle-orm";
import { closeDb, db } from "../db/index.js";
import { users } from "../db/schema.js";
import { log } from "../lib/logger.js";
import { createPasswordLink, Refused } from "../services/people.js";

async function run(): Promise<number> {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    process.stderr.write("usage: reset-password.ts <email>\n");
    return 2;
  }
  const [person] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!person) {
    process.stderr.write(`Nobody in the portal uses the email ${email}.\n`);
    return 1;
  }
  try {
    const link = await createPasswordLink(person.id);
    log.info(
      { event: "password_link.created_cli", target_id: person.id },
      "password link made from the command line",
    );
    process.stdout.write(`Set a new password here, until ${link.expiresAt}:\n${link.url}\n`);
    return 0;
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    process.stderr.write(`${err.message}\n`);
    return 1;
  }
}

const code = await run();
await closeDb();
process.exit(code);
