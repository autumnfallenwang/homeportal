import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { SessionGate } from "@/components/session";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </SessionGate>
  );
}
