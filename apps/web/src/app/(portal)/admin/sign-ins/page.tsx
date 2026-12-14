"use client";

import type { SignInResult } from "@homeportal/shared";
import { PageHead } from "@/components/admin/page-head";
import { useLoad } from "@/components/admin/use-load";
import { FormError, Loading } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { deviceName, formatDateTime } from "@/lib/format";

const RESULT: Record<SignInResult, { label: string; bad: boolean }> = {
  ok: { label: "Right password", bad: false },
  wrong: { label: "Wrong password", bad: true },
  paused: { label: "Paused", bad: true },
  limited: { label: "Too many tries", bad: true },
};

export default function SignInsPage() {
  const { data: entries, error } = useLoad(api.signIns);
  return (
    <div className="space-y-5">
      <PageHead
        title="Sign-ins"
        description="The last 200 times someone gave a password to the portal, to sign in or again for an app. Kept for 180 days."
      />
      <FormError>{error}</FormError>
      {!entries && !error && <Loading />}
      {entries && (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Who</th>
                <th className="px-4 py-2.5 font-medium">Result</th>
                <th className="px-4 py-2.5 font-medium">Device</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                    {formatDateTime(entry.at)}
                  </td>
                  <td className="px-4 py-2.5">
                    {entry.personName ?? (
                      <span className="text-muted-foreground">{entry.email} (nobody)</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <Badge variant={RESULT[entry.result].bad ? "destructive" : "secondary"}>
                      {RESULT[entry.result].label}
                    </Badge>
                    {entry.forApp && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        again, for {entry.forApp}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                    {deviceName(entry.userAgent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
