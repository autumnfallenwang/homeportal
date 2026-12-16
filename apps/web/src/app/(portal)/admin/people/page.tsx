"use client";

import { ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AddPersonDialog } from "@/components/admin/person-dialog";
import { FormError, Loading } from "@/components/form";
import { useHome } from "@/components/shell/home-data";
import { Page } from "@/components/shell/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/components/use-load";
import { api } from "@/lib/api";
import { accessSummary, formatDateTime, initials } from "@/lib/format";

const load = async () => {
  const [people, apps] = await Promise.all([api.people(), api.apps()]);
  return { people, apps };
};

export default function PeoplePage() {
  const { data, error, reload } = useLoad(load);
  const [adding, setAdding] = useState(false);
  // Your own access is in the sidebar too.
  const { reload: reloadSidebar } = useHome();

  return (
    <Page
      title="People"
      description="Who can sign in, and which apps they can open. Open someone to change them."
      actions={
        <Button onClick={() => setAdding(true)} disabled={!data}>
          <UserPlus />
          Add person
        </Button>
      }
    >
      <FormError>{error}</FormError>
      {!data && !error && <Loading />}
      {data && (
        <ul aria-label="People" className="-mx-4 divide-y border-y md:mx-0">
          {data.people.map((person) => (
            <li key={person.id}>
              <Link
                href={`/admin/people/${person.id}`}
                className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-brand md:px-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand"
                >
                  {initials(person.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{person.name}</span>
                    {person.isAdmin && <Badge variant="outline">Admin</Badge>}
                    {person.status === "paused" && <Badge variant="destructive">Paused</Badge>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {accessSummary(person.access, data.apps)}
                  </span>
                </span>
                <span className="hidden shrink-0 text-right text-xs text-muted-foreground sm:block">
                  {!person.hasPassword
                    ? "No password yet"
                    : person.lastSignInAt
                      ? `Last sign-in ${formatDateTime(person.lastSignInAt)}`
                      : "Never signed in"}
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
      {data && adding && (
        <AddPersonDialog
          apps={data.apps}
          onClose={() => setAdding(false)}
          onAdded={() => {
            void reload();
            void reloadSidebar();
          }}
        />
      )}
    </Page>
  );
}
