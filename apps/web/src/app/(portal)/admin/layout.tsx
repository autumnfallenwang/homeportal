"use client";

import type { ReactNode } from "react";
import { useMe } from "@/components/session";
import { Page } from "@/components/shell/shell";

/** The screens only a portal admin sees. The API refuses everyone else on every call. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  if (!me.isAdmin)
    return (
      <Page title="Manage">
        <p className="py-16 text-center text-sm text-muted-foreground">
          Only a portal admin can open this page.
        </p>
      </Page>
    );
  return children;
}
