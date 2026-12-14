// Signing in, the first admin, and setting a password from a one-time link (ADR 0009).
import { z } from "zod";
import { AppKey } from "./apps.js";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Better Auth keeps emails in lower case, so we do too. */
export const Email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter an email address.").max(254));

export const PersonName = z.string().trim().min(1, "Enter a name.").max(80);

export const Password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX);

export const SignInInput = z.object({
  email: Email,
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type SignInInput = z.infer<typeof SignInInput>;

/** First run only: creates the portal admin. */
export const SetupInput = z.object({ name: PersonName, email: Email, password: Password });
export type SetupInput = z.infer<typeof SetupInput>;

export const PasswordLinkToken = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]{32,64}$/,
    "This link isn't complete. Open it again, or ask for a new one.",
  );

export const SetPasswordInput = z.object({ token: PasswordLinkToken, password: Password });
export type SetPasswordInput = z.infer<typeof SetPasswordInput>;

export const ChangePasswordInput = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX),
  newPassword: Password,
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordInput>;

/** The password asked again for an app that wants it (ADR 0013). */
export const ConfirmInput = z.object({
  app: AppKey,
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type ConfirmInput = z.infer<typeof ConfirmInput>;

/** Where sign-in or the password-again page leads back to: a page of a registered app. */
export interface ReturnTarget {
  url: string;
  name: string;
  key: string;
}
