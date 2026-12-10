"use client";

import {
  type AccessDefaults,
  type AccessEntry,
  type AdminApp,
  FAMILY_ROLES,
  type FamilyRole,
  type PasswordLink,
  type Person,
} from "@homeportal/shared";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, messageOf } from "@/lib/api";
import { FAMILY_ROLE_LABEL, formatDateTime } from "@/lib/format";
import { AccessEditor } from "./access-editor";

const sameAccess = (a: AccessEntry[], b: AccessEntry[]) =>
  a.length === b.length && a.every((x) => b.some((y) => y.app === x.app && y.role === x.role));

/** Add a person (`person` null), or change one. Adding ends with their password link. */
export function PersonDialog({
  person,
  apps,
  defaults,
  onClose,
  onSaved,
}: {
  person: Person | null;
  apps: AdminApp[];
  defaults: AccessDefaults;
  onClose: () => void;
  onSaved: () => void;
}) {
  const me = useMe();
  const id = useId();
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [familyRole, setFamilyRole] = useState<FamilyRole>(person?.familyRole ?? "kid");
  const [access, setAccess] = useState<AccessEntry[]>(person?.access ?? defaults.kid);
  const [active, setActive] = useState(person?.status !== "paused");
  const [isAdmin, setIsAdmin] = useState(person?.isAdmin ?? false);
  const [added, setAdded] = useState<{ name: string; link: PasswordLink } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function chooseFamilyRole(role: FamilyRole) {
    setFamilyRole(role);
    // Only a new person starts from the defaults. Changing someone's family role later changes no access.
    if (!person) setAccess(defaults[role]);
  }

  async function add() {
    const created = await api.addPerson({ name, email, familyRole, access });
    onSaved();
    setAdded({ name: created.name, link: await api.createPasswordLink(created.id) });
  }

  async function change(current: Person) {
    const patch = {
      ...(name.trim() !== current.name ? { name } : {}),
      ...(email.trim().toLowerCase() !== current.email ? { email } : {}),
      ...(familyRole !== current.familyRole ? { familyRole } : {}),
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
              <Label htmlFor={`${id}-role`}>Family role</Label>
              <Select value={familyRole} onValueChange={(v) => chooseFamilyRole(v as FamilyRole)}>
                <SelectTrigger id={`${id}-role`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FAMILY_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {FAMILY_ROLE_LABEL[role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {person
                  ? "Changing it doesn't change the apps below."
                  : "Fills in the apps below. You can change each one."}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Apps</p>
              <AccessEditor apps={apps} value={access} onChange={setAccess} />
            </div>
            {person && (
              <div className="space-y-3">
                <Toggle
                  label="Active"
                  hint="Off: they're signed out and can't open any app. Nothing is deleted."
                  checked={active}
                  onChange={setActive}
                />
                <Toggle
                  label="Portal admin"
                  hint="Can manage people, access and apps."
                  checked={isAdmin}
                  onChange={setIsAdmin}
                />
              </div>
            )}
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
