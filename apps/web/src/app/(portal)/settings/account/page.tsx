"use client";

import { PASSWORD_MIN } from "@homeportal/shared";
import { Check } from "lucide-react";
import Link from "next/link";
import { type SyntheticEvent, useState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form";
import { useMe } from "@/components/session";
import { Section } from "@/components/shell/section";
import { Page } from "@/components/shell/shell";
import { api, messageOf } from "@/lib/api";

const EMPTY = { current: "", next: "", confirm: "" };

/** Settings › Account: who you are here, and your password. */
export default function AccountPage() {
  const me = useMe();
  return (
    <Page title="Account">
      <div className="max-w-xl space-y-6">
        <Section
          title="Profile"
          description={
            me.isAdmin ? (
              <>
                Change them in{" "}
                <Link href="/admin/people" className="text-brand underline">
                  People
                </Link>
                .
              </>
            ) : (
              "To change your name or email, ask a portal admin."
            )
          }
        >
          <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="min-w-0 truncate">{me.name}</dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="min-w-0 truncate">{me.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd>{me.isAdmin ? "Portal admin" : "Member"}</dd>
          </dl>
        </Section>
        <Section
          title="Password"
          description="Changing it signs you out on every other device. This one stays signed in."
        >
          <PasswordForm />
        </Section>
      </div>
    </Page>
  );
}

function PasswordForm() {
  const me = useMe();
  const [values, setValues] = useState(EMPTY);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const bind = (name: keyof typeof EMPTY) => ({
    type: "password",
    required: true,
    value: values[name],
    onChange: (e: { target: { value: string } }) => {
      setValues((v) => ({ ...v, [name]: e.target.value }));
      setState("idle");
      setError(null);
    },
  });

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (values.next !== values.confirm) return setError("The new passwords don't match.");
    setState("busy");
    setError(null);
    try {
      await api.changePassword({ currentPassword: values.current, newPassword: values.next });
      setValues(EMPTY);
      setState("done");
    } catch (err) {
      setError(messageOf(err));
      setState("idle");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Lets password managers tie the new password to this person. */}
      <input type="email" autoComplete="username" value={me.email} readOnly hidden />
      <Field label="Current password" autoComplete="current-password" {...bind("current")} />
      <Field
        label="New password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        hint={`At least ${PASSWORD_MIN} characters.`}
        {...bind("next")}
      />
      <Field label="New password again" autoComplete="new-password" {...bind("confirm")} />
      <FormError>{error}</FormError>
      <div className="flex items-center gap-3">
        <SubmitButton busy={state === "busy"}>Change password</SubmitButton>
        {state === "done" && (
          <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
            <Check className="size-4 text-ok" /> Password changed
          </span>
        )}
      </div>
    </form>
  );
}
