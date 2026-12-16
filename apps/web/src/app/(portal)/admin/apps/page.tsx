"use client";

import type { AdminApp } from "@homeportal/shared";
import { Plus } from "lucide-react";
import { useState } from "react";
import { AppDialog } from "@/components/admin/app-dialog";
import { AppIcon } from "@/components/app-icon";
import { FormError, Loading } from "@/components/form";
import { useHome } from "@/components/shell/home-data";
import { Page } from "@/components/shell/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/components/use-load";
import { api } from "@/lib/api";

export default function AppsPage() {
  const { data: apps, error, reload } = useLoad(api.apps);
  const [editing, setEditing] = useState<AdminApp | "new" | null>(null);
  // An app's name and icon are in the sidebar too.
  const { reload: reloadSidebar } = useHome();

  return (
    <Page
      title="Apps"
      description="The apps on the front page. An app that hasn't moved yet ignores the access set here."
      actions={
        <Button onClick={() => setEditing("new")}>
          <Plus />
          Register app
        </Button>
      }
    >
      <FormError>{error}</FormError>
      {!apps && !error && <Loading />}
      {apps && (
        <ul className="divide-y rounded-xl border bg-card shadow-xs">
          {apps.map((app) => (
            <li key={app.key} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <AppIcon icon={app.icon} className="size-9 rounded-lg" />
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{app.name}</span>
                  {app.kind === "link" && <Badge variant="outline">Admin link</Badge>}
                </div>
                <p className="truncate text-sm text-muted-foreground">{app.url}</p>
                {app.kind === "app" && (
                  <p className="text-xs text-muted-foreground">
                    {app.roles.length ? `Roles: ${app.roles.join(", ")}` : "No roles"}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Edit ${app.name}`}
                onClick={() => setEditing(app)}
              >
                Edit
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <AppDialog
          app={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void reload();
            void reloadSidebar();
          }}
        />
      )}
    </Page>
  );
}
