"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type SectionTab = { label: string; href: string };

/** Tabs for a sidebar section that groups several pages under one entry
 *  (Telecallers). Longest matching href wins, so a drill-down such as
 *  /telecallers/performance/detail keeps "Performance" highlighted. */
export function SectionTabs({ tabs, label }: { tabs: SectionTab[]; label: string }) {
  const pathname = usePathname();
  const active = tabs
    .filter((t) => pathname === t.href || pathname.startsWith(t.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav aria-label={label} className="border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 print:hidden">
      <div className="-mb-px flex gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active === t.href ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors",
              active === t.href
                ? "border-primary-600 text-primary-700"
                : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export const TELECALLER_TABS: SectionTab[] = [
  { label: "Performance", href: "/dashboard/telecallers/performance" },
  { label: "Comparison", href: "/dashboard/telecallers/comparison" },
  { label: "Coaching", href: "/dashboard/telecallers/coaching" },
  { label: "Attendance", href: "/dashboard/telecallers/attendance" },
  { label: "Team", href: "/dashboard/team" },
];
