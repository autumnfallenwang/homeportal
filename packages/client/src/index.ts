// The portal check every home app installs (ADR 0007): who is this person, and can they use this app?
//
//   import { portalAuth } from "@homeportal/client";
//   app.use("/api/*", portalAuth({ app: "homework" }));
//
// It has no dependencies of its own, so it fits whatever versions of Hono and Zod an app uses. Every failure ends in
// a refusal: there is no path on which an error lets someone in.

export { type PortalAuthOptions, type PortalEnv, portalAuth, requireRole } from "./hono.js";
export {
  type CheckResult,
  createPortalClient,
  type FamilyMember,
  type PortalClient,
  type PortalClientOptions,
  type PortalPerson,
  PortalUnavailable,
} from "./portal.js";
