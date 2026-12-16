"use client";

import type { AccessEntry, AdminApp, PasswordLink, Person } from "@homeportal/shared";
import { type SyntheticEvent, useId, useState } from "react";
import { CopyBox, Field, FormError, SubmitButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, messageOf } from "@/lib/api";
import { changesOf, type PersonValues } from "@/lib/edits";
import { formatDateTime } from "@/lib/format";
import { AccessEditor } from "./access-editor";

/** Saves what changed. True when the details changed, which for yourself are on every page. */
export async function savePerson(current: Person, values: PersonValues): Promise<boolean> {
  const { details, access } = changesOf(current, values);
  if (Object.keys(details).length > 0) await api.updatePerson(current.id, details);
  if (access) await api.setAccess(current.id, access);
  return Object.keys(details).length > 0;
}

/** Add a person. It ends with their password link. */
export function AddPersonDialog({
  apps,
  onClose,
  onAdded,
}: {
  apps: AdminApp[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  // A new person can open nothing until an app is given here (ADR 0005).
  const [access, setAccess] = useState<AccessEntry[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [added, setAdded] = useState<{ name: string; link: PasswordLink } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.addPerson({ name, email, access, isAdmin });
      onAdded();
      setAdded({ name: created.name, link: await api.createPasswordLink(created.id) });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {added ? (
          <PasswordLinkView name={added.name} link={added.link} onClose={onClose} />
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Add a person</DialogTitle>
              <DialogDescription>
                They choose their own password from a link you give them.
              </DialogDescription>
            </DialogHeader>
            <Field
              label="Name"
              required
              maxLength={80}
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label="Email"
              type="email"
              required
              autoComplete="off"
              hint="They sign in with it."
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Apps</p>
              <AccessEditor apps={apps} value={access} onChange={setAccess} />
            </div>
            <Toggle
              label="Portal admin"
              hint="Can manage people, access and apps. Opens no app by itself."
              checked={isAdmin}
              onChange={setIsAdmin}
            />
            <FormError>{error}</FormError>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <SubmitButton busy={busy}>Add person</SubmitButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

export function PasswordLinkView({
  name,
  link,
  onClose,
}: {
  name: string;
  link: PasswordLink;
  onClose: () => void;
}) {
  return (
    <div className="space-y-5">
      <DialogHeader>
        <DialogTitle>Password link for {name}</DialogTitle>
        <DialogDescription>
          Give this only to {name}: whoever opens it can set the password. It works once, until{" "}
          {formatDateTime(link.expiresAt)}, and isn't shown again.
        </DialogDescription>
      </DialogHeader>
      <CopyBox label="Link" value={link.url} />
      <DialogFooter>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  );
}

/** Asks first: a new link ends the one this person may still be holding. */
export function PasswordLinkDialog({ person, onClose }: { person: Person; onClose: () => void }) {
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
