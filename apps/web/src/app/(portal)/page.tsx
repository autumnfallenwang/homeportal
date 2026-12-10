"use client";

import type { HomeApp, HomeResponse } from "@homeportal/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppIcon } from "@/components/app-icon";
import { FormError, Loading } from "@/components/form";
import { useMe } from "@/components/session";
import { api, messageOf } from "@/lib/api";
import { greeting } from "@/lib/format";

/** The front page: the apps this person can open. */
export default function HomePage() {
  const me = useMe();
  const [home, setHome] = useState<HomeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.home().then(setHome, (err) => setError(messageOf(err)));
  }, []);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">
        {greeting(new Date().getHours())}, {me.name.split(" ")[0]}
      </h1>
      <FormError>{error}</FormError>
      {!home && !error && <Loading />}
      {home && (
        <>
          {home.apps.length > 0 ? (
            <Tiles label="Your apps" apps={home.apps} />
          ) : (
            <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              {me.isAdmin ? (
                <>
                  You can't open any app yet. Give yourself access in{" "}
                  <Link href="/admin/people" className="text-brand underline">
                    People
                  </Link>
                  .
                </>
              ) : (
                "You can't open any app yet. Ask a parent to give you access."
              )}
            </div>
          )}
          {home.links.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">Admin</h2>
              <Tiles label="Admin links" apps={home.links} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Tiles({ label, apps }: { label: string; apps: HomeApp[] }) {
  return (
    <ul aria-label={label} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {apps.map((app) => (
        <li key={app.key}>
          <a
            href={app.url}
            className="flex h-full items-center gap-3.5 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-brand"
          >
            <AppIcon icon={app.icon} />
            <span className="min-w-0">
              <span className="block font-medium">{app.name}</span>
              <span className="block text-sm text-muted-foreground">{app.description}</span>
              {!app.usesPortal && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Separate from this sign-in
                </span>
              )}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
