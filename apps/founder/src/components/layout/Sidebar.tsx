"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  BadgeCheck,
  Inbox,
  Settings,
  FileText,
  ShieldCheck,
  PhoneCall,
  Users,
  TrendingDown,
  Megaphone,
  CalendarClock,
  FileStack,
  BellRing,
  MessageCircleQuestion,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

// One entry per area. Areas with several pages (Telecallers) show tabs on the
// page itself, and Leakage is a single page with both reports, so the sidebar
// stays short. `also` lists extra route prefixes that belong to an entry, so
// e.g. /dashboard/team still lights up Telecallers. Notifications live in the
// top bar's bell, not here. Not listed on purpose, because each has an entry
// point from its parent page: Pipeline Board and AI Insight Feed (Dashboard),
// Lead Quality, Archived and Import (All Leads), the Settings sub-pages, and
// every detail route.
type NavItem = { label: string; href: string; icon: typeof Users; also?: string[] };

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutGrid }],
  },
  {
    label: "Leads",
    items: [
      { label: "All Leads", href: "/dashboard/leads", icon: Inbox },
      { label: "Clients", href: "/dashboard/clients", icon: BadgeCheck },
      { label: "Visits & Meetings", href: "/dashboard/appointments", icon: CalendarClock },
      { label: "Brochures & Files", href: "/dashboard/files", icon: FileStack },
    ],
  },
  {
    label: "Calls",
    items: [{ label: "All Calls", href: "/dashboard/calls", icon: PhoneCall }],
  },
  {
    label: "Team",
    items: [
      // One entry for every telecaller page; the page itself has tabs
      // (Performance, Comparison, Coaching, Attendance, Team).
      { label: "Telecallers", href: "/dashboard/telecallers/performance", icon: Users,
        also: ["/dashboard/telecallers", "/dashboard/team"] },
    ],
  },
  {
    label: "Leakage",
    items: [
      { label: "Escalations", href: "/dashboard/escalations", icon: BellRing },
      { label: "Leakage", href: "/dashboard/leakage", icon: TrendingDown },
    ],
  },
  {
    label: "AI insights",
    items: [
      { label: "Ask LeadPilot", href: "/dashboard/ask", icon: MessageCircleQuestion },
      { label: "Report Generator", href: "/dashboard/insights/reports", icon: FileText },
    ],
  },
  {
    // Its own group, and the item says "Ad" out loud, because "Campaigns"
    // alone collides with the CALLING campaigns the rest of the product talks
    // about. This one is money spent on Meta/Google.
    label: "Ad spend",
    items: [{ label: "Ad Spend & ROI", href: "/dashboard/campaigns", icon: Megaphone }],
  },
  {
    label: "System",
    items: [
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);
const ALL_HREFS = ALL_ITEMS.flatMap((i) => [i.href, ...(i.also ?? [])]);

// Exact match for "/dashboard" (the root — every other route also starts
// with "/dashboard", so a prefix match here would light up Dashboard on
// every single page). Everything else matches its own sub-pages too, so the
// highlight survives drilling into e.g. All Leads -> Lead Detail or
// Settings -> Organisation Profile instead of going dark.
function matches(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(href + "/");
}

// LONGEST match wins. Whenever the nav lists a route nested under another nav
// item, a plain prefix test lights up BOTH the parent and the child — two
// highlighted rows, with no way to tell which page you are actually on.
// Picking the most specific matching href resolves that, while still letting a
// non-nav drill-down fall back to highlighting its nearest listed ancestor:
// /dashboard/calls/detail lights up All Calls, /dashboard/leads/kanban and
// /dashboard/leads/quality light up All Leads, and
// /dashboard/telecallers/performance/detail/call-log lights up Performance
// Matrix. Keep this even while no nav href happens to nest under another —
// the fallback is what stops every detail route going dark.
function isActiveHref(pathname: string, href: string) {
  if (!matches(pathname, href)) return false;
  return !ALL_HREFS.some((other) => other !== href && other.length > href.length && matches(pathname, other));
}

function isActive(pathname: string, item: NavItem) {
  return [item.href, ...(item.also ?? [])].some((h) => isActiveHref(pathname, h));
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 -translate-x-full flex-col overflow-y-auto border-r border-slate-200 bg-white px-3 py-5 transition-transform duration-200 ease-in-out",
          "lg:static lg:z-auto lg:translate-x-0",
          open && "translate-x-0"
        )}
      >
        <button
          onClick={onClose}
          aria-label="Close menu"
          className="mb-4 flex items-center justify-end text-slate-400 hover:text-slate-600 lg:hidden"
        >
          <X className="size-5" />
        </button>
        <nav className="flex flex-col gap-4">
          {NAV.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">{group.label}</p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const active = isActive(pathname, item);
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} onClick={onClose} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors", active ? "bg-primary-50 text-primary-700" : "text-slate-600 hover:bg-slate-50")}>
                      <Icon className="size-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* /privacy is the public privacy-policy URL the Play Store listing for
            the telecaller app points at, but nothing in the product linked to
            it — it was reachable only by typing the URL. Anchored to the bottom
            of the sidebar, the conventional place for policy links. */}
        <div className="mt-auto pt-4">
          <Link
            href="/privacy"
            onClick={onClose}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600"
          >
            <ShieldCheck className="size-3.5" />
            Privacy Policy
          </Link>
        </div>
      </aside>
    </>
  );
}
