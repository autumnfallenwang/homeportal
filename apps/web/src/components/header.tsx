"use client";

import { KeyRound, LogOut, Users } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { useMe } from "@/components/session";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { initials } from "@/lib/format";
import { signOut as signOutEverywhere } from "@/lib/sign-out";

export function Header() {
  const me = useMe();

  async function signOut() {
    // A full load, so nothing of this person stays in the page. If the API didn't answer, the session is still
    // there and the front page shows it.
    await signOutEverywhere();
    window.location.assign("/");
  }

  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight"
        >
          <Logo />
          Home
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`${me.name}: account menu`}
              className="flex size-9 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground outline-offset-2"
            >
              {initials(me.name)}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate text-sm font-medium">{me.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{me.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {me.isAdmin && (
              <DropdownMenuItem asChild>
                <Link href="/admin/people">
                  <Users />
                  People and apps
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href="/account">
                <KeyRound />
                Change password
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
