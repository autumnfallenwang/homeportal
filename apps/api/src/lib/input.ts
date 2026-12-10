import type { Context } from "hono";
import type { z } from "zod";
import { Refused } from "../services/people.js";

/** The request body, checked. The first problem becomes the 400's message, written for the person typing. */
export async function readBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  throw new Refused(parsed.error.issues[0]?.message ?? "That isn't valid.");
}
