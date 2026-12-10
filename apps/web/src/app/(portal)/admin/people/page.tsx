"use client";

import type { PasswordLink, Person } from "@homeportal/shared";
import { KeyRound, UserPlus } from "lucide-react";
import { useState } from "react";
import { PageHead } from "@/components/admin/page-head";
import { PasswordLinkView, PersonDialog } from "@/components/admin/person-dialog";
import { useLoad } from "@/components/admin/use-load";
import { FormError, Loading } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, messageOf } from "@/lib/api";
import { accessSummary, FAMILY_ROLE_LABEL, formatDateTime, initials } from "@/lib/format";

const load = async () => {
  const [people, apps, defaults] = await Promise.all([api.people(), api.apps(), api.defaults()]);
  return { people, apps, defaults };
};

export default function PeoplePage() {
  const { data, error, reload } = useLoad(load);
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [linkFor, setLinkFor] = useState<Person | null>(null);

  return (
    <div className="space-y-5">
      <PageHead
        title="People"
        description="Who can sign in, and which apps they can open."
        action={
          <Button onClick={() => setEditing("new")} disabled={!data}>
            <UserPlus />
            Add person
          </Button>
        }
      />
      <FormError>{error}</FormError>
      {!data && !error && <Loading />}
      {data && (
        <ul className="divide-y rounded-xl border bg-card shadow-xs">
          {data.people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand"
              >
                {initials(person.name)}
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{person.name}</span>
                  <Badge variant="secondary">{FAMILY_ROLE_LABEL[person.familyRole]}</Badge>
                  {person.isAdmin && <Badge variant="outline">Admin</Badge>}
                  {person.status === "paused" && <Badge variant="destructive">Paused</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {accessSummary(person.access, data.apps)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {person.email} ·{" "}
                  {!person.hasPassword
                    ? "No password yet"
                    : person.lastSignInAt
                      ? `Last sign-in ${formatDateTime(person.lastSignInAt)}`
                      : "Never signed in"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={person.status === "paused"}
                  aria-label={`Password link for ${person.name}`}
                  onClick={() => setLinkFor(person)}
                >
                  <KeyRound />
                  Password link
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Edit ${person.name}`}
                  onClick={() => setEditing(person)}
                >
                  Edit
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && editing && (
        <PersonDialog
          person={editing === "new" ? null : editing}
          apps={data.apps}
          defaults={data.defaults}
          onClose={() => setEditing(null)}
          onSaved={() => void reload()}
        />
      )}
      {linkFor && <LinkDialog person={linkFor} onClose={() => setLinkFor(null)} />}
    </div>
  );
}

/** Asks first: a new link ends the one this person may still be holding. */
function LinkDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const [link, setLink] = useState<PasswordLink | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {link ? (
          <PasswordLinkView name={person.name} link={link} onClose={onClose} />
        ) : (
          <div className="space-y-5">
            <DialogHeader>
              <DialogTitle>Make a password link for {person.name}?</DialogTitle>
              <DialogDescription>
                Any earlier link stops working.{" "}
                {person.hasPassword &&
                  "The current password works until the new one is set, which then signs them out everywhere else."}
              </DialogDescription>
            </DialogHeader>
            <FormError>{error}</FormError>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  api.createPasswordLink(person.id).then(setLink, (err) => setError(messageOf(err)))
                }
              >
                Make link
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
