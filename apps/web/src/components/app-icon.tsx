import type { AppIcon as Icon } from "@homeportal/shared";
import {
  AppWindow,
  BookOpen,
  CalendarDays,
  ChartColumn,
  type LucideIcon,
  MessagesSquare,
  Newspaper,
  Rocket,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** White on each of these is at least 4.5:1. */
const LOOK: Record<Icon, { icon: LucideIcon; label: string; className: string }> = {
  app: { icon: AppWindow, label: "Window", className: "bg-slate-600" },
  calendar: { icon: CalendarDays, label: "Calendar", className: "bg-red-600" },
  book: { icon: BookOpen, label: "Book", className: "bg-emerald-700" },
  shield: { icon: ShieldCheck, label: "Shield", className: "bg-indigo-600" },
  message: { icon: MessagesSquare, label: "Messages", className: "bg-orange-700" },
  news: { icon: Newspaper, label: "Newspaper", className: "bg-sky-700" },
  deploy: { icon: Rocket, label: "Rocket", className: "bg-slate-600" },
  chart: { icon: ChartColumn, label: "Chart", className: "bg-slate-600" },
};

export const iconLabel = (icon: Icon) => LOOK[icon].label;

export function AppIcon({ icon, className }: { icon: Icon; className?: string }) {
  const { icon: Glyph, className: color } = LOOK[icon] ?? LOOK.app;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl text-white",
        color,
        className,
      )}
    >
      <Glyph className="size-1/2" />
    </span>
  );
}
