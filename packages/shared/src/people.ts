// People, their family role, and what they can open (ADRs 0003, 0005, 0008).
import { z } from "zod";
import { Email, PersonName } from "./account.js";
import { AppKey } from "./apps.js";

export const FAMILY_ROLES = ["parent", "kid"] as const;
export type FamilyRole = (typeof FAMILY_ROLES)[number];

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
  familyRole: z.enum(FAMILY_ROLES),
  /** Left out, the family role's defaults are used. */
  access: AccessList.optional(),
});
export type CreatePersonInput = z.input<typeof CreatePersonInput>;

export const UpdatePersonInput = z
  .object({
    name: PersonName,
    email: Email,
    familyRole: z.enum(FAMILY_ROLES),
    status: z.enum(PERSON_STATUSES),
    isAdmin: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." });
export type UpdatePersonInput = z.input<typeof UpdatePersonInput>;

export const SetAccessInput = z.object({ access: AccessList });
export type SetAccessInput = z.infer<typeof SetAccessInput>;

export const SetDefaultsInput = z.object({ familyRole: z.enum(FAMILY_ROLES), access: AccessList });
export type SetDefaultsInput = z.infer<typeof SetDefaultsInput>;

export type AccessDefaults = Record<FamilyRole, AccessEntry[]>;

/** The signed-in person, as the portal's own web app sees them. */
export interface Me {
  id: string;
  name: string;
  email: string;
  familyRole: FamilyRole;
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

export interface SignInEntry {
  id: string;
  /** Null when the email belongs to nobody. */
  personName: string | null;
  email: string;
  result: SignInResult;
  userAgent: string | null;
  at: string;
}
