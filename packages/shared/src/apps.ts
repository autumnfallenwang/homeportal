// The registered apps and how they look on the front page.
import { z } from "zod";

/** `app`: a home app, opened by the people with access. `link`: Argo CD and Grafana, shown only to portal admins. */
export const APP_KINDS = ["app", "link"] as const;
export type AppKind = (typeof APP_KINDS)[number];

/** Icons an admin can pick. The web app maps each to a lucide icon. */
export const APP_ICONS = [
  "app",
  "calendar",
  "book",
  "shield",
  "message",
  "news",
  "deploy",
  "chart",
] as const;
export type AppIcon = (typeof APP_ICONS)[number];

export const AppKey = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,39}$/, "Use lower-case letters, digits and dashes.");

const RoleName = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9-]{0,29}$/, "Use lower-case letters, digits and dashes.");

/** Only http(s), and only the address of the app itself: people are sent back to pages under this origin. */
export const AppUrl = z
  .string()
  .trim()
  .max(300)
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return (url.protocol === "http:" || url.protocol === "https:") && !url.username;
      } catch {
        return false;
      }
    },
    { message: "Enter a full address, like http://homework.arch.internal" },
  );

const appFields = {
  name: z.string().trim().min(1, "Enter a name.").max(60),
  description: z.string().trim().max(120),
  url: AppUrl,
  icon: z.enum(APP_ICONS),
  kind: z.enum(APP_KINDS),
  /** Empty when the app has no roles: people either have access or don't. */
  roles: z
    .array(RoleName)
    .max(10)
    .refine((roles) => new Set(roles).size === roles.length, {
      message: "A role is listed twice.",
    }),
  /** Off until the app has moved: before that it ignores the access set here and asks for its own sign-in. */
  usesPortal: z.boolean(),
};

export const CreateAppInput = z.object({
  key: AppKey,
  ...appFields,
  description: appFields.description.default(""),
  icon: appFields.icon.default("app"),
  kind: appFields.kind.default("app"),
  roles: appFields.roles.default([]),
  usesPortal: appFields.usesPortal.default(false),
});
export type CreateAppInput = z.input<typeof CreateAppInput>;

export const UpdateAppInput = z
  .object(appFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to change." });
export type UpdateAppInput = z.infer<typeof UpdateAppInput>;

/** An app as the admin screens see it. */
export interface AdminApp {
  key: string;
  name: string;
  description: string;
  url: string;
  icon: AppIcon;
  kind: AppKind;
  roles: string[];
  usesPortal: boolean;
  /** Whether a secret for the family list has been made. The secret itself is shown once and never again. */
  hasSecret: boolean;
}

/** A tile on the front page. */
export interface HomeApp {
  key: string;
  name: string;
  description: string;
  url: string;
  icon: AppIcon;
  /** False: the app still asks for its own sign-in. */
  usesPortal: boolean;
}

export interface HomeResponse {
  apps: HomeApp[];
  /** Argo CD and Grafana: portal admins only, empty for everyone else. */
  links: HomeApp[];
}
