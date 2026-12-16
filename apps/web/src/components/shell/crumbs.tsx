import { ChevronRight } from "lucide-react";
import Link from "next/link";

/** A page's title under its list: "People › Sam". */
export function Crumbs({
  parent,
  href,
  current,
}: {
  parent: string;
  href: string;
  current: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link href={href} className="shrink-0 text-muted-foreground hover:text-foreground">
        {parent}
      </Link>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{current}</span>
    </span>
  );
}
