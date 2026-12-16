import { redirect } from "next/navigation";

/** Where Change password used to be. */
export default function OldAccountPage() {
  redirect("/settings/account");
}
