"use client";

import type { AccessEntry, AdminApp } from "@homeportal/shared";
import { useId } from "react";
import { AppIcon } from "@/components/app-icon";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

// Values the app's own roles can't have: role names start with a letter.
const NONE = "-";
const OPEN = "+";

/** One line per app: no access, or access as one of its roles. */
export function AccessEditor({
  apps,
  value,
  onChange,
}: {
  apps: AdminApp[];
  value: AccessEntry[];
  onChange: (value: AccessEntry[]) => void;
}) {
  const id = useId();
  return (
    <ul className="divide-y rounded-lg border">
      {apps
        .filter((app) => app.kind === "app")
        .map((app) => {
          const entry = value.find((e) => e.app === app.key);
          const labelId = `${id}-${app.key}`;
          return (
            <li key={app.key} className="flex items-center justify-between gap-3 px-3 py-2">
              <span id={labelId} className="flex min-w-0 items-center gap-2.5 text-sm font-medium">
                <AppIcon icon={app.icon} className="size-7 rounded-lg" />
                <span className="truncate">{app.name}</span>
              </span>
              <Select
                value={entry ? (entry.role ?? OPEN) : NONE}
                onValueChange={(choice) =>
                  onChange([
                    ...value.filter((e) => e.app !== app.key),
                    ...(choice === NONE
                      ? []
                      : [{ app: app.key, role: choice === OPEN ? null : choice }]),
                  ])
                }
              >
                <SelectTrigger
                  size="sm"
                  aria-labelledby={labelId}
                  className={cn("w-32", !entry && "text-muted-foreground")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No access</SelectItem>
                  {app.roles.length === 0 && <SelectItem value={OPEN}>Access</SelectItem>}
                  {app.roles.map((role) => (
                    <SelectItem key={role} value={role} className="capitalize">
                      <span className="capitalize">{role}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </li>
          );
        })}
    </ul>
  );
}
