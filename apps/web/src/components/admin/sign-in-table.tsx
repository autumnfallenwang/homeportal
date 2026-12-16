import type { SignInEntry, SignInResult } from "@homeportal/shared";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { deviceName, formatDateTime } from "@/lib/format";

const RESULT: Record<SignInResult, { label: string; bad: boolean }> = {
  ok: { label: "Right password", bad: false },
  wrong: { label: "Wrong password", bad: true },
  paused: { label: "Paused", bad: true },
  limited: { label: "Too many tries", bad: true },
};

/** Sign-in log lines as plain rows. `showWho` off on a person's own page. */
export function SignInTable({
  entries,
  showWho = true,
}: {
  entries: SignInEntry[];
  showWho?: boolean;
}) {
  return (
    <div className="-mx-4 overflow-x-auto md:mx-0">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium md:pl-0">When</th>
            {showWho && <th className="px-4 py-2.5 font-medium">Who</th>}
            <th className="px-4 py-2.5 font-medium">Result</th>
            <th className="px-4 py-2.5 font-medium">Device</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums md:pl-0">
                {formatDateTime(entry.at)}
              </td>
              {showWho && (
                <td className="px-4 py-2.5">
                  {entry.personId && entry.personName ? (
                    <Link
                      href={`/admin/people/${entry.personId}`}
                      className="hover:text-brand hover:underline"
                    >
                      {entry.personName}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{entry.email} (nobody)</span>
                  )}
                </td>
              )}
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
  );
}
