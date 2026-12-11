"use client";

import type { AccessEntry, AdminApp, PasswordLink, Person } from "@homeportal/shared";
import { type SyntheticEvent, useId, useState } from "react";
import { CopyBox, Field, FormError, SubmitButton } from "@/components/form";
import { useMe } from "@/components/session";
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
import { formatDateTime } from "@/lib/format";
import { AccessEditor } from "./access-editor";

const sameAccess = (a: AccessEntry[], b: AccessEntry[]) =>
  a.length === b.length && a.every((x) => b.some((y) => y.app === x.app && y.role === x.role));

/** Add a person (`person` null), or change one. Adding ends with their password link. */
export function PersonDialog({
  person,
  apps,
  onClose,
  onSaved,
}: {
  person: Person | null;
  apps: AdminApp[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const me = useMe();
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  // A new person can open nothing until an app is given here (ADR 0005).
  const [access, setAccess] = useState<AccessEntry[]>(person?.access ?? []);
  const [active, setActive] = useState(person?.status !== "paused");
  const [isAdmin, setIsAdmin] = useState(person?.isAdmin ?? false);
  const [added, setAdded] = useState<{ name: string; link: PasswordLink } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const created = await api.addPerson({ name, email, access, isAdmin });
    onSaved();
    setAdded({ name: created.name, link: await api.createPasswordLink(created.id) });
  }

  async function change(current: Person) {
    const patch = {
      ...(name.trim() !== current.name ? { name } : {}),
      ...(email.trim().toLowerCase() !== current.email ? { email } : {}),
      ...(active !== (current.status === "active")
        ? { status: active ? ("active" as const) : ("paused" as const) }
        : {}),
      ...(isAdmin !== current.isAdmin ? { isAdmin } : {}),
    };
    if (Object.keys(patch).length > 0) await api.updatePerson(current.id, patch);
    if (!sameAccess(access, current.access)) await api.setAccess(current.id, access);
    onSaved();
    // My own name or admin setting is on every page.
    if (current.id === me.id && Object.keys(patch).length > 0) return window.location.reload();
    onClose();
  }

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await (person ? change(person) : add());
    } catch (err) {
      setError(messageOf(err));
      onSaved();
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
              <DialogTitle>{person ? person.name : "Add a person"}</DialogTitle>
              <DialogDescription>
                {person
                  ? "Changes reach the apps within a minute."
                  : "They choose their own password from a link you give them."}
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
            <div className="space-y-3">
              {person && (
                <Toggle
                  label="Active"
                  hint="Off: they're signed out and can't open any app. Nothing is deleted."
                  checked={active}
                  onChange={setActive}
                />
              )}
              <Toggle
                label="Portal admin"
                hint="Can manage people, access and apps. Opens no app by itself."
                checked={isAdmin}
                onChange={setIsAdmin}
              />
            </div>
            <FormError>{error}</FormError>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <SubmitButton busy={busy}>{person ? "Save" : "Add person"}</SubmitButton>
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
