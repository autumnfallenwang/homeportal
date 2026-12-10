"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useMe } from "@/components/session";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin/people", label: "People" },
  { href: "/admin/apps", label: "Apps" },
  { href: "/admin/defaults", label: "Defaults" },
  { href: "/admin/sign-ins", label: "Sign-ins" },
];

/** The screens only a portal admin sees. The API refuses everyone else on every call. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const path = usePathname();
  if (!me.isAdmin)
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Only a portal admin can open this page.
      </p>
    );
  return (
    <div className="space-y-6">
      <nav aria-label="Admin" className="flex flex-wrap gap-x-1 border-b">
        {TABS.map((tab) => {
          const current = path.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm",
                current
                  ? "border-brand font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
