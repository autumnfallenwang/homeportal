"use client";

import { Check, Copy, Loader2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A labelled text field, with an optional line of help under it. */
export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: ReactNode } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}

export function SubmitButton({
  busy,
  children,
  ...props
}: { busy: boolean } & ComponentProps<typeof Button>) {
  return (
    <Button type="submit" disabled={busy} {...props}>
      {busy && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}

export function Loading({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16">
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
      {children && (
        <p role="status" className="text-sm text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  );
}

/** Something to hand over: a password link, an app's secret. */
export function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const id = useId();

  async function copy() {
    const field = document.getElementById(id) as HTMLInputElement | null;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Over plain HTTP browsers don't offer the clipboard API, so select the text and use the old command.
      field?.select();
      if (!document.execCommand("copy")) return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          className="font-mono text-xs"
        />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check className="text-ok" /> : <Copy />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
    </div>
  );
}
