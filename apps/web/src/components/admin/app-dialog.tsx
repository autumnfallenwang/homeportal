"use client";

import { type AdminApp, APP_ICONS, type AppKind, type AppIcon as Icon } from "@homeportal/shared";
import { type SyntheticEvent, useId, useState } from "react";
import { AppIcon, iconLabel } from "@/components/app-icon";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, messageOf } from "@/lib/api";
import { type AppValues, appInput, appValuesOf } from "@/lib/edits";

/** The app's tile and roles. */
export function AppFields({
  values,
  onChange,
}: {
  values: AppValues;
  onChange: (patch: Partial<AppValues>) => void;
}) {
  const id = useId();
  return (
    <>
      <Field
        label="Name"
        required
        maxLength={60}
        value={values.name}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <Field
        label="Description"
        maxLength={120}
        value={values.description}
        onChange={(e) => onChange({ description: e.target.value })}
      />
      <Field
        label="Address"
        type="url"
        required
        hint="After sign-in, people are only sent back to pages at this address."
        value={values.url}
        onChange={(e) => onChange({ url: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-icon`}>Icon</Label>
          <Select value={values.icon} onValueChange={(v) => onChange({ icon: v as Icon })}>
            <SelectTrigger id={`${id}-icon`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {APP_ICONS.map((name) => (
                <SelectItem key={name} value={name}>
                  <AppIcon icon={name} className="size-5 rounded-md [&_svg]:text-white" />
                  {iconLabel(name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-kind`}>Shown to</Label>
          <Select value={values.kind} onValueChange={(v) => onChange({ kind: v as AppKind })}>
            <SelectTrigger id={`${id}-kind`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="app">People with access</SelectItem>
              <SelectItem value="link">Portal admins</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {values.kind === "app" && (
        <Field
          label="Roles"
          placeholder="parent, child"
          hint="Separated by commas. Leave empty if people simply have access or don't."
          value={values.roles}
          onChange={(e) => onChange({ roles: e.target.value })}
        />
      )}
    </>
  );
}

/** Register an app. It stays closed until people are given access. */
export function RegisterAppDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (app: AdminApp) => void;
}) {
  const [key, setKey] = useState("");
  const [values, setValues] = useState(() => appValuesOf(null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onAdded(await api.addApp({ key, ...appInput(values) }));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Register an app</DialogTitle>
            <DialogDescription>It stays closed until you give people access.</DialogDescription>
          </DialogHeader>
          <Field
            label="Key"
            required
            placeholder="homebooks"
            pattern="[a-z][a-z0-9\-]{1,39}"
            title="Lower-case letters, digits and dashes"
            hint="What the app calls itself when it asks the portal. It can't change later."
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <AppFields values={values} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton busy={busy}>Register</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Make or replace the app's secret for the family list: shown once. */
export function AppSecretDialog({ app, onClose }: { app: AdminApp; onClose: () => void }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setError(null);
    try {
      setSecret((await api.createAppSecret(app.key)).secret);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <div className="space-y-5">
          <DialogHeader>
            <DialogTitle>
              {secret ? `Secret for ${app.name}` : `Make a secret for ${app.name}?`}
            </DialogTitle>
            <DialogDescription>
              {secret
                ? "Put it in the app's cluster secret as HOMEPORTAL_APP_SECRET. It isn't shown again."
                : `The app needs it only to read the list of its people. ${app.hasSecret ? "The current secret stops working at once." : ""}`}
            </DialogDescription>
          </DialogHeader>
          {secret && <CopyBox label="Secret" value={secret} />}
          <FormError>{error}</FormError>
          <DialogFooter>
            {secret ? (
              <Button onClick={onClose}>Done</Button>
            ) : (
              <>
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button disabled={busy} onClick={() => void make()}>
                  Make secret
                </Button>
              </>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Asks first: everyone loses access, and who had it is forgotten. */
export function RemoveAppDialog({
  app,
  onClose,
  onRemoved,
}: {
  app: AdminApp;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.removeApp(app.key);
      onRemoved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <div className="space-y-5">
          <DialogHeader>
            <DialogTitle>Remove {app.name} from the portal?</DialogTitle>
            <DialogDescription>
              Everyone loses access to it, and who had access is forgotten. The app's own data
              stays.
            </DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
