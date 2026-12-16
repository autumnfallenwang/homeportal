"use client";

import type { Person, SignInEntry } from "@homeportal/shared";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useState } from "react";
import { SignInTable } from "@/components/admin/sign-in-table";
import { FormError, Loading } from "@/components/form";
import { Page } from "@/components/shell/shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLoad } from "@/components/use-load";
import { api, messageOf } from "@/lib/api";

const EVERYONE = "-";

export default function SignInsPage() {
  return (
    <Page
      title="Sign-ins"
      description="The last 200 times someone gave a password to the portal, to sign in or again for an app. Kept for 180 days."
    >
      {/* The filters are in the address, which is only known in the browser. */}
      <Suspense fallback={<Loading />}>
        <SignInLog />
      </Suspense>
    </Page>
  );
}

/** The filters live in the address, so a person's page can link to theirs. */
function SignInLog() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const person = params.get("person") ?? "";
  const failed = params.get("failed") === "1";
  const { data: people } = useLoad(api.people);
  const [entries, setEntries] = useState<SignInEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setEntries(null);
    setError(null);
    api.signIns({ person: person || undefined, failed }).then(
      (list) => current && setEntries(list),
      (err) => current && setError(messageOf(err)),
    );
    return () => {
      current = false;
    };
  }, [person, failed]);

  const show = (next: { person?: string; failed?: boolean }) => {
    const query = new URLSearchParams({
      ...((next.person ?? person) ? { person: next.person ?? person } : {}),
      ...((next.failed ?? failed) ? { failed: "1" } : {}),
    }).toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const who = people?.find((p) => p.id === person)?.name;
  const filtered = Boolean(person) || failed;

  return (
    <div className="space-y-5">
      <Filters
        people={people}
        person={person}
        failed={failed}
        onPerson={(id) => show({ person: id })}
        onFailed={(on) => show({ failed: on })}
      />
      <FormError>{error}</FormError>
      {!entries && !error && <Loading />}
      {entries && entries.length > 0 && (
        <>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {entries.length === 200 ? "The newest 200" : `${entries.length}`}{" "}
            {failed ? "failed " : ""}
            {entries.length === 1 ? "sign-in" : "sign-ins"}
            {who ? ` by ${who}` : ""}
          </p>
          <SignInTable entries={entries} showWho={!person} />
        </>
      )}
      {entries && entries.length === 0 && (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {filtered ? (
            <>
              <p>
                No {failed ? "failed " : ""}sign-ins{who ? ` by ${who}` : ""} in the last 180 days.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => router.replace(pathname)}
              >
                Show all sign-ins
              </Button>
            </>
          ) : (
            "No sign-ins yet."
          )}
        </div>
      )}
    </div>
  );
}

function Filters({
  people,
  person,
  failed,
  onPerson,
  onFailed,
}: {
  people: Person[] | null;
  person: string;
  failed: boolean;
  onPerson: (id: string) => void;
  onFailed: (on: boolean) => void;
}) {
  const id = useId();
  // A person no longer in the list (or a hand-typed address) still shows as chosen.
  const known = !person || people?.some((p) => p.id === person);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex items-center gap-2">
        <Label htmlFor={`${id}-person`} className="text-muted-foreground">
          Person
        </Label>
        <Select
          value={person || EVERYONE}
          onValueChange={(value) => onPerson(value === EVERYONE ? "" : value)}
          disabled={!people}
        >
          <SelectTrigger id={`${id}-person`} size="sm" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYONE}>Everyone</SelectItem>
            {!known && <SelectItem value={person}>Someone else</SelectItem>}
            {people?.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <Switch id={`${id}-failed`} checked={failed} onCheckedChange={onFailed} />
        <Label htmlFor={`${id}-failed`}>Failed only</Label>
      </div>
    </div>
  );
}
