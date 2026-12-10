import { createHash, randomBytes } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** An unguessable token that is safe in a URL: 32 random bytes, 43 characters. */
export const randomToken = () => randomBytes(32).toString("base64url");
