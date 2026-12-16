"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  CircleUser,
  History,
  House,
  LayoutGrid,
  Loader2,
  LogOut,
  type LucideIcon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { AppIcon } from "@/components/app-icon";
import { Logo } from "@/components/logo";
import { useMe } from "@/components/session";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/format";
import {
  type Glyph,
  groupOpen,
  isActive,
  type NavGroup,
  type NavItem,
  SETTINGS_ITEM,
} from "@/lib/nav";
import { signOut as signOutEverywhere } from "@/lib/sign-out";
import { cn } from "@/lib/utils";

const GLYPHS: Record<Glyph, LucideIcon> = {
  home: House,
  people: Users,
  apps: LayoutGrid,
  "sign-ins": History,
  settings: Settings,
  back: ArrowLeft,
  account: CircleUser,
  appearance: Palette,
};

function NavIcon({ icon }: { icon: NavItem["icon"] }) {
  if ("app" in icon) return <AppIcon icon={icon.app} className="size-5 rounded-[5px]" />;
  const Glyph = GLYPHS[icon.glyph];
  return (
    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
      <Glyph className="size-4" />
    </span>
  );
}

const rowLook = (active: boolean) =>
  cn(
    "flex items-center rounded-md text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand",
    active
      ? "bg-sidebar-accent font-medium text-foreground"
      : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
  );

/** One row. Another site's address is a plain link (a full load, like the front page's tiles). */
function Row({
  item,
  pathname,
  rail,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  rail?: boolean;
  onNavigate?: () => void;
}) {
  const active = isActive(pathname, item);
  const className = cn(
    rowLook(active),
    rail ? "size-9 justify-center" : "min-h-11 gap-2.5 px-2.5 md:min-h-9",
  );
  const body = (
    <>
      <NavIcon icon={item.icon} />
      <span className={rail ? "sr-only" : "min-w-0 flex-1 truncate"}>{item.label}</span>
      {!rail && item.external === "tool" && (
        <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 opacity-60" />
      )}
    </>
  );
  const title = rail ? item.label : undefined;
  if (item.external)
    return (
      <a href={item.href} title={title} className={className}>
        {body}
      </a>
    );
  return (
    <Link
      href={item.href}
      title={title}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={className}
    >
      {body}
    </Link>
  );
}

/** A group: its label folds it, and a folded one shows how many rows it hides. */
function Group({
  group,
  pathname,
  folded,
  onFold,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  folded: ReadonlySet<string>;
  onFold: (id: string, folded: boolean) => void;
  onNavigate?: () => void;
}) {
  const listId = useId();
  const open = groupOpen(group, folded);
  const rows = (
    <ul id={listId} className="space-y-0.5">
      {group.items.map((item) => (
        <li key={item.key}>
          <Row item={item} pathname={pathname} onNavigate={onNavigate} />
        </li>
      ))}
    </ul>
  );
  if (!group.label) return rows;
  const label = "px-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground";
  return (
    <div className="pt-4">
      {group.foldable && group.id ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => group.id && onFold(group.id, open)}
          className={cn(
            label,
            "flex min-h-8 w-full items-center gap-1 rounded-md text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand",
          )}
        >
          <span className="flex-1">{group.label}</span>
          {!open && (
            <span className="tabular-nums normal-case tracking-normal">{group.items.length}</span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-3.5 transition-transform", !open && "-rotate-90")}
          />
        </button>
      ) : (
        <p className={cn(label, "flex min-h-8 items-center")}>{group.label}</p>
      )}
      {open && rows}
    </div>
  );
}

/** Signs out of the portal and of the apps signed in from this browser (ADR 0016), then reloads. */
function useSignOut() {
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    // A full load, so nothing of this person stays in the page. If the API didn't answer, the session is still
    // there and the front page shows it.
    await signOutEverywhere();
    window.location.assign("/");
  }
  return { busy, signOut };
}

function SignOutButton({ className }: { className?: string }) {
  const { busy, signOut } = useSignOut();
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Sign out"
      aria-label="Sign out"
      disabled={busy}
      onClick={() => void signOut()}
      className={cn("size-9 shrink-0 text-muted-foreground", className)}
    >
      {busy ? <Loader2 className="animate-spin" /> : <LogOut />}
    </Button>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground"
    >
      {initials(name)}
    </span>
  );
}

/** Who is signed in: opens Settings › Account. Then signing out. */
function Profile({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  return (
    <div className="flex items-center gap-1">
      <Link
        href="/settings/account"
        onClick={onNavigate}
        title="Your account"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1.5 outline-none hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Avatar name={me.name} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{me.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {me.isAdmin ? "Admin" : "Member"}
          </span>
        </span>
      </Link>
      <SignOutButton />
    </div>
  );
}

function Brand({ action }: { action: ReactNode }) {
  return (
    <div className="flex h-14 shrink-0 items-center gap-2 pr-2 pl-3">
      <Link
        href="/"
        className="flex items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Logo />
        Home
      </Link>
      <span className="ml-auto">{action}</span>
    </div>
  );
}

export interface SidebarProps {
  groups: NavGroup[];
  pathname: string;
  /** The main sidebar has Settings above the profile; Settings' own doesn't. */
  showSettings: boolean;
  folded: ReadonlySet<string>;
  onFoldGroup: (id: string, folded: boolean) => void;
}

/** The open sidebar: on wide screens beside the page, on phones in the menu. */
export function SidebarPanel({
  groups,
  pathname,
  showSettings,
  folded,
  onFoldGroup,
  headerAction,
  onNavigate,
}: SidebarProps & { headerAction: ReactNode; onNavigate?: () => void }) {
  return (
    <>
      <Brand action={headerAction} />
      <nav aria-label="Portal" className="flex-1 overflow-y-auto px-2 pb-3">
        {groups.map((group) => (
          <Group
            key={group.id ?? "top"}
            group={group}
            pathname={pathname}
            folded={folded}
            onFold={onFoldGroup}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
      <div className="shrink-0 space-y-0.5 border-t p-2">
        {showSettings && <Row item={SETTINGS_ITEM} pathname={pathname} onNavigate={onNavigate} />}
        <Profile onNavigate={onNavigate} />
      </div>
    </>
  );
}

/** The folded sidebar on wide screens: icons only, each named on hover. Groups don't fold here. */
export function SidebarRail({
  groups,
  pathname,
  showSettings,
  onUnfold,
}: Omit<SidebarProps, "folded" | "onFoldGroup"> & { onUnfold: () => void }) {
  const me = useMe();
  return (
    <>
      <div className="flex h-14 shrink-0 items-center justify-center">
        <Link href="/" title="Home" className="rounded-md">
          <Logo />
          <span className="sr-only">Home</span>
        </Link>
      </div>
      <Button
        variant="ghost"
        size="icon"
        title="Show the sidebar"
        aria-label="Show the sidebar"
        onClick={onUnfold}
        className="mx-auto size-9 shrink-0 text-muted-foreground"
      >
        <PanelLeftOpen />
      </Button>
      <nav
        aria-label="Portal"
        className="flex flex-1 flex-col items-center gap-0.5 overflow-y-auto py-2"
      >
        {groups.map((group, index) => (
          <div key={group.id ?? "top"} className="flex flex-col items-center gap-0.5">
            {index > 0 && <span aria-hidden="true" className="my-1.5 h-px w-6 bg-border" />}
            {group.items.map((item) => (
              <Row key={item.key} item={item} pathname={pathname} rail />
            ))}
          </div>
        ))}
      </nav>
      <div className="flex shrink-0 flex-col items-center gap-1 border-t py-2">
        {showSettings && <Row item={SETTINGS_ITEM} pathname={pathname} rail />}
        <Link href="/settings/account" title={`${me.name}: your account`} className="rounded-full">
          <Avatar name={me.name} />
          <span className="sr-only">Your account</span>
        </Link>
        <SignOutButton />
      </div>
    </>
  );
}

export function FoldButton({ onFold }: { onFold: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Fold the sidebar"
      aria-label="Fold the sidebar"
      onClick={onFold}
      className="size-9 text-muted-foreground"
    >
      <PanelLeftClose />
    </Button>
  );
}

export function CloseMenuButton({ onClose }: { onClose: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Close the menu"
      onClick={onClose}
      className="size-9 text-muted-foreground"
    >
      <X />
    </Button>
  );
}
