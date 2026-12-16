"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { useMe } from "@/components/session";
import { Button } from "@/components/ui/button";
import {
  FOLDED_GROUPS_KEY,
  FOLDED_SIDEBAR_KEY,
  inSettings,
  mainNav,
  parseFolded,
  settingsNav,
  unfoldFor,
} from "@/lib/nav";
import { HomeProvider, useHome } from "./home-data";
import { CloseMenuButton, FoldButton, SidebarPanel, SidebarRail } from "./sidebar";

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // A private window may refuse: the choice then lasts until the page is left.
  }
}

const MenuContext = createContext<() => void>(() => {});

/**
 * The signed-in frame, as in the other home apps: the sidebar on the left, each page with its title bar on the right.
 * On phones the sidebar is a menu, opened from the title bar.
 *
 * Rendered only inside a `SessionGate`, so only in the browser: the stored choices are read as it starts.
 */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <HomeProvider>
      <Frame>{children}</Frame>
    </HomeProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const me = useMe();
  const { home } = useHome();
  const pathname = usePathname() ?? "/";
  const settings = inSettings(pathname);
  const groups = settings ? settingsNav() : mainNav(me, home);

  const [railOnly, setRailOnly] = useState(() => readStored(FOLDED_SIDEBAR_KEY) === "true");
  const [folded, setFolded] = useState<Set<string>>(() =>
    parseFolded(readStored(FOLDED_GROUPS_KEY)),
  );
  const [menuOpen, setMenuOpen] = useState(false);

  const foldSidebar = (value: boolean) => {
    setRailOnly(value);
    writeStored(FOLDED_SIDEBAR_KEY, String(value));
  };
  const saveFolded = (next: Set<string>) => {
    setFolded(next);
    writeStored(FOLDED_GROUPS_KEY, JSON.stringify([...next]));
  };
  const foldGroup = (id: string, fold: boolean) => {
    const next = new Set<string>(folded);
    if (fold) next.add(id);
    else next.delete(id);
    saveFolded(next);
  };

  // Arriving at a page opens its folded group. `groups` changes when the apps load, so it is checked then too.
  const groupKey = groups.map((g) => g.id).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new page or new groups only, not on every fold
  useEffect(() => {
    const next = unfoldFor(groups, folded, pathname);
    if (next !== folded) saveFolded(new Set(next));
  }, [pathname, groupKey]);

  // A link in the menu was followed: close it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes on each new page
  useEffect(() => setMenuOpen(false), [pathname]);

  const nav = { groups, pathname, showSettings: !settings };

  return (
    <MenuContext.Provider value={() => setMenuOpen(true)}>
      <div className="flex min-h-dvh">
        <aside
          className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex ${
            railOnly ? "w-14" : "w-60"
          }`}
        >
          {railOnly ? (
            <SidebarRail {...nav} onUnfold={() => foldSidebar(false)} />
          ) : (
            <SidebarPanel
              {...nav}
              folded={folded}
              onFoldGroup={foldGroup}
              headerAction={<FoldButton onFold={() => foldSidebar(true)} />}
            />
          )}
        </aside>

        <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 md:hidden" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r bg-sidebar text-sidebar-foreground shadow-lg duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left md:hidden"
            >
              <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
              <SidebarPanel
                {...nav}
                folded={folded}
                onFoldGroup={foldGroup}
                headerAction={<CloseMenuButton onClose={() => setMenuOpen(false)} />}
                onNavigate={() => setMenuOpen(false)}
              />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>

        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </MenuContext.Provider>
  );
}

/**
 * A page in the frame: a slim title bar that stays at the top (the title, then at most an action or two), and the
 * page under it. On phones the bar also opens the menu.
 */
export function Page({
  title,
  documentTitle,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  /** The browser tab's title, when `title` isn't plain text. */
  documentTitle?: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const openMenu = useContext(MenuContext);
  const tabTitle = documentTitle ?? (typeof title === "string" ? title : null);
  useEffect(() => {
    if (tabTitle) document.title = `${tabTitle} · Home`;
  }, [tabTitle]);

  // One wrapper, not a fragment: on a new page Next.js scrolls its first element into view, and it skips a sticky one.
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-4 md:px-8">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open the menu"
            onClick={openMenu}
            className="-ml-2 size-9 shrink-0 md:hidden"
          >
            <Menu />
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">
            {title}
          </h1>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 md:px-8">
        {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        {children}
      </div>
    </div>
  );
}
