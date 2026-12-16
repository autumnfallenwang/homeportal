"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RegisterAppDialog } from "@/components/admin/app-dialog";
import { AppIcon } from "@/components/app-icon";
import { FormError, Loading } from "@/components/form";
import { useHome } from "@/components/shell/home-data";
import { Page } from "@/components/shell/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/components/use-load";
import { api } from "@/lib/api";

export default function AppsPage() {
  const router = useRouter();
  const { data: apps, error } = useLoad(api.apps);
  const [adding, setAdding] = useState(false);
  // A new app may be in the sidebar too.
  const { reload: reloadSidebar } = useHome();

  return (
    <Page
      title="Apps"
      description="The apps on the front page. Open one to change its tile, see who can open it, or make its secret."
      actions={
        <Button onClick={() => setAdding(true)}>
          <Plus />
          Register app
        </Button>
      }
    >
      <FormError>{error}</FormError>
      {!apps && !error && <Loading />}
      {apps && apps.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No apps yet. Register the first one.
        </p>
      )}
      {apps && apps.length > 0 && (
        <ul aria-label="Apps" className="-mx-4 divide-y border-y md:mx-0">
          {apps.map((app) => (
            <li key={app.key}>
              <Link
                href={`/admin/apps/${app.key}`}
                className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-brand md:px-3"
              >
                <AppIcon icon={app.icon} className="size-9 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{app.name}</span>
                    {app.kind === "link" && <Badge variant="outline">Admin tool</Badge>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{app.url}</span>
                </span>
                <span className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
                  {app.kind === "link"
                    ? "Portal admins"
                    : app.roles.length
                      ? `Roles: ${app.roles.join(", ")}`
                      : "No roles"}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <RegisterAppDialog
          onClose={() => setAdding(false)}
          onAdded={(app) => {
            void reloadSidebar();
            router.push(`/admin/apps/${app.key}`);
          }}
        />
      )}
    </Page>
  );
}
