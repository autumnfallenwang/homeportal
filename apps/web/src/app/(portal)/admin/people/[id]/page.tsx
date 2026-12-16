"use client";

import type { AdminApp, Person, SignInEntry } from "@homeportal/shared";
import { Check, KeyRound } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type SyntheticEvent, useState } from "react";
import { AccessEditor } from "@/components/admin/access-editor";
import { PasswordLinkDialog, savePerson, Toggle } from "@/components/admin/person-dialog";
import { SignInTable } from "@/components/admin/sign-in-table";
import { Field, FormError, Loading, SubmitButton } from "@/components/form";
import { useMe } from "@/components/session";
import { Crumbs } from "@/components/shell/crumbs";
import { useHome } from "@/components/shell/home-data";
import { Section } from "@/components/shell/section";
import { Page } from "@/components/shell/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/components/use-load";
import { api, messageOf } from "@/lib/api";
import { changesOf, type PersonValues, valuesOf } from "@/lib/edits";
import { formatDateTime, initials } from "@/lib/format";

/** How many of their sign-ins this page shows; Sign-ins has the rest. */
const RECENT = 10;

export default function PersonPage() {
  const { id } = useParams<{ id: string }>();
  // A new person is a new page: nothing of the last one carries over.
  return <PersonView key={id} id={id} />;
}

function PersonView({ id }: { id: string }) {
  const { data, error, reload } = useLoad(async () => {
    const [people, apps, signIns] = await Promise.all([
      api.people(),
      api.apps(),
      api.signIns({ person: id }),
    ]);
    return { person: people.find((p) => p.id === id) ?? null, apps, signIns };
  });

  if (!data)
    return (
      <Page title="People">
        <FormError>{error}</FormError>
        {!error && <Loading />}
      </Page>
    );
  if (!data.person)
    return (
      <Page title="People">
        <p className="py-10 text-center text-sm text-muted-foreground">
          There's no such person.{" "}
          <Link href="/admin/people" className="text-brand underline">
            Back to People
          </Link>
        </p>
      </Page>
    );
  return (
    <PersonDetails
      person={data.person}
      apps={data.apps}
      signIns={data.signIns}
      error={error}
      onSaved={reload}
    />
  );
}

function PersonDetails({
  person,
  apps,
  signIns,
  error: loadError,
  onSaved,
}: {
  person: Person;
  apps: AdminApp[];
  signIns: SignInEntry[];
  error: string | null;
  onSaved: () => Promise<void>;
}) {
  const me = useMe();
  const { reload: reloadSidebar } = useHome();
  const [values, setValues] = useState<PersonValues>(() => valuesOf(person));
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const changes = changesOf(person, values);

  const set = (patch: Partial<PersonValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setState("idle");
    setError(null);
  };

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      const detailsChanged = await savePerson(person, values);
      // Your own name or admin setting is on every page.
      if (person.id === me.id && detailsChanged) return window.location.reload();
      await onSaved();
      void reloadSidebar();
      setState("saved");
    } catch (err) {
      setError(messageOf(err));
      setState("idle");
      // One of the two calls may have gone through.
      await onSaved();
    }
  }

  const passwordState = !person.hasPassword
    ? "No password yet: they set one from a password link."
    : person.lastSignInAt
      ? `Has a password. Last signed in ${formatDateTime(person.lastSignInAt)}.`
      : "Has a password, and hasn't signed in yet.";

  return (
    <Page
      title={<Crumbs parent="People" href="/admin/people" current={person.name} />}
      documentTitle={person.name}
    >
      <FormError>{loadError}</FormError>
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand"
        >
          {initials(person.name)}
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-lg font-semibold tracking-tight">
            {person.name}
            {person.isAdmin && <Badge variant="outline">Admin</Badge>}
            {person.status === "paused" && <Badge variant="destructive">Paused</Badge>}
          </p>
          <p className="truncate text-sm text-muted-foreground">{person.email}</p>
        </div>
      </div>

      <form onSubmit={submit} className="max-w-2xl space-y-6">
        <Section title="Details" className="border-t pt-6 first:border-t first:pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Name"
              required
              maxLength={80}
              autoComplete="off"
              value={values.name}
              onChange={(e) => set({ name: e.target.value })}
            />
            <Field
              label="Email"
              type="email"
              required
              autoComplete="off"
              hint="They sign in with it."
              value={values.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          </div>
        </Section>
        <Section title="Apps" description="Changes reach the apps within a minute.">
          <AccessEditor apps={apps} value={values.access} onChange={(access) => set({ access })} />
        </Section>
        <Section title="Status">
          <div className="space-y-4">
            <Toggle
              label="Active"
              hint="Off: they're signed out and can't open any app. Nothing is deleted."
              checked={values.active}
              onChange={(active) => set({ active })}
            />
            <Toggle
              label="Portal admin"
              hint="Can manage people, access and apps. Opens no app by itself."
              checked={values.isAdmin}
              onChange={(isAdmin) => set({ isAdmin })}
            />
          </div>
        </Section>
        <div className="flex flex-wrap items-center gap-3 border-t pt-5">
          <SubmitButton busy={state === "busy"} disabled={!changes.any || state === "busy"}>
            Save changes
          </SubmitButton>
          {changes.any && state !== "busy" && (
            <Button type="button" variant="ghost" onClick={() => set(valuesOf(person))}>
              Discard
            </Button>
          )}
          {state === "saved" && !changes.any && (
            <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
              <Check className="size-4 text-ok" /> Saved
            </span>
          )}
          <FormError>{error}</FormError>
        </div>
      </form>

      <div className="max-w-2xl space-y-6">
        <Section
          title="Password"
          description={passwordState}
          className="border-t pt-6 first:border-t first:pt-6"
        >
          <div>
            <Button
              variant="outline"
              disabled={person.status === "paused"}
              onClick={() => setLinkOpen(true)}
            >
              <KeyRound />
              Make a password link
            </Button>
            {person.status === "paused" && (
              <p className="mt-2 text-xs text-muted-foreground">Make them active first.</p>
            )}
          </div>
        </Section>
      </div>

      <Section
        title="Recent sign-ins"
        description="Each time they gave their password, to sign in or again for an app."
        className="border-t pt-6 first:border-t first:pt-6"
        action={
          signIns.length > RECENT ? (
            <Link
              href={`/admin/sign-ins?person=${person.id}`}
              className="text-sm text-brand underline"
            >
              See all {signIns.length}
            </Link>
          ) : undefined
        }
      >
        {signIns.length > 0 ? (
          <SignInTable entries={signIns.slice(0, RECENT)} showWho={false} />
        ) : (
          <p className="text-sm text-muted-foreground">None in the last 180 days.</p>
        )}
      </Section>

      {linkOpen && <PasswordLinkDialog person={person} onClose={() => setLinkOpen(false)} />}
    </Page>
  );
}
