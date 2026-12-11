-- No family role (ADR 0012): a person is a portal admin or not, and has access and a role per app. The Parent and Kid
-- defaults go with it; the access people already have stays as it is.
DROP TABLE "access_defaults" CASCADE;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_family_role";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "family_role";
