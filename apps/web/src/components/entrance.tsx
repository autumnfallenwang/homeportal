import type { ReactNode } from "react";
import { Logo } from "./logo";

/** The pages seen before signing in: a logo, a title and one card. */
export function Entrance({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="size-11" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

export const entranceCard = "space-y-4 rounded-xl border bg-card p-5 shadow-xs";
