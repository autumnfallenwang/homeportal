"use client";

import { SignInTable } from "@/components/admin/sign-in-table";
import { FormError, Loading } from "@/components/form";
import { Page } from "@/components/shell/shell";
import { useLoad } from "@/components/use-load";
import { api } from "@/lib/api";

export default function SignInsPage() {
  const { data: entries, error } = useLoad(() => api.signIns());
  return (
    <Page
      title="Sign-ins"
      description="The last 200 times someone gave a password to the portal, to sign in or again for an app. Kept for 180 days."
    >
      <FormError>{error}</FormError>
      {!entries && !error && <Loading />}
      {entries && <SignInTable entries={entries} />}
    </Page>
  );
}
