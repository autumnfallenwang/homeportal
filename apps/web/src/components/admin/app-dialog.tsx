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
import { Toggle } from "./person-dialog";

/** Register an app (`app` null), or change one: its tile, its roles, its secret. */
export function AppDialog({
  app,
  onClose,
  onSaved,
}: {
  app: AdminApp | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const [key, setKey] = useState("");
  const [name, setName] = useState(app?.name ?? "");
  const [description, setDescription] = useState(app?.description ?? "");
  const [url, setUrl] = useState(app?.url ?? "http://");
  const [icon, setIcon] = useState<Icon>(app?.icon ?? "app");
  const [kind, setKind] = useState<AppKind>(app?.kind ?? "app");
  const [roles, setRoles] = useState(app?.roles.join(", ") ?? "");
  const [usesPortal, setUsesPortal] = useState(app?.usesPortal ?? false);
  const [step, setStep] = useState<"form" | "remove" | "secret">("form");
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>, then: () => void) {
    setBusy(true);
    setError(null);
    try {
      await work();
      onSaved();
      then();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: SyntheticEvent) {
    e.preventDefault();
    const fields = {
      name,
      description,
      url,
      icon,
      kind,
      roles: kind === "app" ? roles.split(/[\s,]+/).filter(Boolean) : [],
      usesPortal: kind === "app" && usesPortal,
    };
    void run(
      () => (app ? api.updateApp(app.key, fields) : api.addApp({ key, ...fields })),
      onClose,
    );
  }

  function go(next: typeof step) {
    setError(null);
    setStep(next);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {step === "form" && (
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
              <DialogTitle>{app ? app.name : "Register an app"}</DialogTitle>
              <DialogDescription>
                {app ? `Its key is ${app.key}.` : "It stays closed until you give people access."}
              </DialogDescription>
            </DialogHeader>
            {!app && (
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
            )}
            <Field
              label="Name"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label="Description"
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Field
              label="Address"
              type="url"
              required
              hint="After sign-in, people are only sent back to pages at this address."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-icon`}>Icon</Label>
                <Select value={icon} onValueChange={(v) => setIcon(v as Icon)}>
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
                <Select value={kind} onValueChange={(v) => setKind(v as AppKind)}>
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
            {kind === "app" && (
              <>
                <Field
                  label="Roles"
                  placeholder="parent, child"
                  hint="Separated by commas. Leave empty if people simply have access or don't."
                  value={roles}
                  onChange={(e) => setRoles(e.target.value)}
                />
                <Toggle
                  label="Uses the portal's sign-in"
                  hint="Turn on once the app has moved. Until then it ignores the access set here."
                  checked={usesPortal}
                  onChange={setUsesPortal}
                />
              </>
            )}
            {app && (
              <div className="flex flex-wrap gap-2 border-t pt-4">
                {app.kind === "app" && (
                  <Button type="button" variant="outline" size="sm" onClick={() => go("secret")}>
                    {app.hasSecret ? "Replace secret" : "Make a secret"}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive"
                  onClick={() => go("remove")}
                >
                  Remove from the portal
                </Button>
              </div>
            )}
            <FormError>{error}</FormError>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <SubmitButton busy={busy}>{app ? "Save" : "Register"}</SubmitButton>
            </DialogFooter>
          </form>
        )}

        {app && step === "remove" && (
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
              <Button variant="outline" onClick={() => go("form")}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => void run(() => api.removeApp(app.key), onClose)}
              >
                Remove
              </Button>
            </DialogFooter>
          </div>
        )}

        {app && step === "secret" && (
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
                  <Button variant="outline" onClick={() => go("form")}>
                    Cancel
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () => setSecret((await api.createAppSecret(app.key)).secret),
                        () => {},
                      )
                    }
                  >
                    Make secret
                  </Button>
                </>
              )}
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
