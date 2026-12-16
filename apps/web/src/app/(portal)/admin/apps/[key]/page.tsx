"use client";

import type { AdminApp, Person } from "@homeportal/shared";
import { ArrowUpRight, Check, ChevronRight, KeyRound, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type SyntheticEvent, useState } from "react";
import { AppFields, AppSecretDialog, RemoveAppDialog } from "@/components/admin/app-dialog";
import { AppIcon } from "@/components/app-icon";
import { FormError, Loading, SubmitButton } from "@/components/form";
import { Crumbs } from "@/components/shell/crumbs";
import { useHome } from "@/components/shell/home-data";
import { Section } from "@/components/shell/section";
import { Page } from "@/components/shell/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/components/use-load";
import { api, messageOf } from "@/lib/api";
import { type AppValues, appChanged, appInput, appValuesOf } from "@/lib/edits";
import { initials } from "@/lib/format";

export default function AppPage() {
  const { key } = useParams<{ key: string }>();
  return <AppView key={key} appKey={key} />;
}

function AppView({ appKey }: { appKey: string }) {
  const { data, error, reload } = useLoad(async () => {
    const [apps, people] = await Promise.all([api.apps(), api.people()]);
    return { app: apps.find((a) => a.key === appKey) ?? null, people };
  });

  if (!data)
    return (
      <Page title="Apps">
        <FormError>{error}</FormError>
        {!error && <Loading />}
      </Page>
    );
  if (!data.app)
    return (
      <Page title="Apps">
        <p className="py-10 text-center text-sm text-muted-foreground">
          There's no such app.{" "}
          <Link href="/admin/apps" className="text-brand underline">
            Back to Apps
          </Link>
        </p>
      </Page>
    );
  return <AppDetails app={data.app} people={data.people} error={error} onSaved={reload} />;
}

function AppDetails({
  app,
  people,
  error: loadError,
  onSaved,
}: {
  app: AdminApp;
  people: Person[];
  error: string | null;
  onSaved: () => Promise<void>;
}) {
  const router = useRouter();
  const { reload: reloadSidebar } = useHome();
  const [values, setValues] = useState<AppValues>(() => appValuesOf(app));
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"secret" | "remove" | null>(null);
  const changed = appChanged(app, values);

  const set = (patch: Partial<AppValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setState("idle");
    setError(null);
  };

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      await api.updateApp(app.key, appInput(values));
      await onSaved();
      // Its name and icon are in the sidebar too.
      void reloadSidebar();
      setState("saved");
    } catch (err) {
      setError(messageOf(err));
      setState("idle");
    }
  }

  return (
    <Page
      title={<Crumbs parent="Apps" href="/admin/apps" current={app.name} />}
      documentTitle={app.name}
    >
      <FormError>{loadError}</FormError>
      <div className="flex items-center gap-3.5">
        <AppIcon icon={app.icon} className="size-12" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-lg font-semibold tracking-tight">
            {app.name}
            {app.kind === "link" && <Badge variant="outline">Admin tool</Badge>}
          </p>
          <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            <span className="shrink-0">Key {app.key} ·</span>
            <a href={app.url} className="flex min-w-0 items-center gap-0.5 hover:text-foreground">
              <span className="truncate">{app.url}</span>
              <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
            </a>
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="max-w-2xl">
        <Section
          title="Tile and roles"
          description="How it shows on the front page and in the sidebar, and the roles people can have in it."
          className="border-t pt-6 first:border-t first:pt-6"
        >
          <div className="space-y-4">
            <AppFields values={values} onChange={set} />
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <SubmitButton busy={state === "busy"} disabled={!changed || state === "busy"}>
              Save changes
            </SubmitButton>
            {changed && state !== "busy" && (
              <Button type="button" variant="ghost" onClick={() => set(appValuesOf(app))}>
                Discard
              </Button>
            )}
            {state === "saved" && !changed && (
              <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
                <Check className="size-4 text-ok" /> Saved
              </span>
            )}
            <FormError>{error}</FormError>
          </div>
        </Section>
      </form>

      <div className="max-w-2xl space-y-6">
        <WhoCanOpen app={app} people={people} />

        {app.kind === "app" && (
          <Section
            title="Secret for the family list"
            description={
              app.hasSecret
                ? "Made, and not shown again. Replacing it stops the current one at once."
                : "None yet. The app needs one only to read the list of its people."
            }
          >
            <div>
              <Button variant="outline" onClick={() => setDialog("secret")}>
                <KeyRound />
                {app.hasSecret ? "Replace the secret" : "Make a secret"}
              </Button>
            </div>
          </Section>
        )}

        <Section
          title="Remove from the portal"
          description="Everyone loses access to it, and who had access is forgotten. The app's own data stays."
        >
          <div>
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => setDialog("remove")}
            >
              <Trash2 />
              Remove {app.name}
            </Button>
          </div>
        </Section>
      </div>

      {dialog === "secret" && (
        <AppSecretDialog
          app={app}
          onClose={() => {
            setDialog(null);
            void onSaved();
          }}
        />
      )}
      {dialog === "remove" && (
        <RemoveAppDialog
          app={app}
          onClose={() => setDialog(null)}
          onRemoved={() => {
            void reloadSidebar();
            router.push("/admin/apps");
          }}
        />
      )}
    </Page>
  );
}

/** The other side of each person's access: who this app lets in, and as what. */
function WhoCanOpen({ app, people }: { app: AdminApp; people: Person[] }) {
  const rows =
    app.kind === "link"
      ? people.filter((p) => p.isAdmin).map((p) => ({ person: p, role: null }))
      : people.flatMap((p) => {
          const entry = p.access.find((a) => a.app === app.key);
          return entry ? [{ person: p, role: entry.role }] : [];
        });
  return (
    <Section
      title="Who can open it"
      description={
        app.kind === "link"
          ? "Every portal admin. Change who is one on their page in People."
          : "Change it on each person's page in People."
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody yet.</p>
      ) : (
        <ul aria-label={`Who can open ${app.name}`} className="-mx-4 divide-y border-y md:mx-0">
          {rows.map(({ person, role }) => (
            <li key={person.id}>
              <Link
                href={`/admin/people/${person.id}`}
                className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-brand md:px-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[0.6875rem] font-semibold text-brand"
                >
                  {initials(person.name)}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
                {person.status === "paused" && <Badge variant="destructive">Paused</Badge>}
                {role && (
                  <Badge variant="secondary" className="capitalize">
                    {role}
                  </Badge>
                )}
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
