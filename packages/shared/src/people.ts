// People, whether they are portal admins, and what they can open (ADRs 0003, 0005, 0008, 0012).
import { z } from "zod";
import { Email, PersonName } from "./account.js";
import { AppKey } from "./apps.js";

export const PERSON_STATUSES = ["active", "paused"] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

/** One app a person can open. `role` is null for an app without roles. */
export const AccessEntry = z.object({ app: AppKey, role: z.string().nullable() });
export type AccessEntry = z.infer<typeof AccessEntry>;

export const AccessList = z
  .array(AccessEntry)
  .max(100)
  .refine((list) => new Set(list.map((e) => e.app)).size === list.length, {
    message: "An app is listed twice.",
  });

export const CreatePersonInput = z.object({
  name: PersonName,
  email: Email,
  /** Left out, they can open nothing: an admin gives each app (ADR 0005). */
  access: AccessList.default([]),
  isAdmin: z.boolean().default(false),
});
export type CreatePersonInput = z.input<typeof CreatePersonInput>;

export const UpdatePersonInput = z
  .object({
    name: PersonName,
    email: Email,
    status: z.enum(PERSON_STATUSES),
    isAdmin: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." });
export type UpdatePersonInput = z.input<typeof UpdatePersonInput>;

export const SetAccessInput = z.object({ access: AccessList });
export type SetAccessInput = z.infer<typeof SetAccessInput>;

/** The signed-in person, as the portal's own web app sees them. */
export interface Me {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
}

export interface Person extends Me {
  status: PersonStatus;
  /** False until they have set a password from a link. */
  hasPassword: boolean;
  lastSignInAt: string | null;
  access: AccessEntry[];
}

export interface PasswordLink {
  url: string;
  expiresAt: string;
}

export const SIGN_IN_RESULTS = ["ok", "wrong", "paused", "limited"] as const;
export type SignInResult = (typeof SIGN_IN_RESULTS)[number];

/** Admin → Sign-ins: one person's, and only the ones that failed. */
export const SignInFilter = z.object({
  person: z.uuid().optional(),
  failed: z.literal("1").optional(),
});
export type SignInFilter = z.infer<typeof SignInFilter>;

export interface SignInEntry {
  id: string;
  /** Null when the email belongs to nobody. */
  personId: string | null;
  personName: string | null;
  email: string;
  result: SignInResult;
  userAgent: string | null;
  /** The app's name when the password was asked again for it (ADR 0013); null for a sign-in. */
  forApp: string | null;
  at: string;
}
