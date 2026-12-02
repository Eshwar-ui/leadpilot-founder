"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneCall, PlayCircle } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { InfoTip } from "@/components/ui/InfoTip";
import { DateRangePicker, type DateRange } from "@/components/ui/DateRangePicker";
import { ApiError, teamApi, telecallersApi, type TelecallerCallRow } from "@/lib/api";
import { cn, VERDICT_TONE } from "@/lib/utils";

/* ---------------------------------------------------------------------------
 * WHY THIS PAGE FANS OUT
 *
 * There is no org-wide call-list endpoint. The backend exposes exactly two
 * things that list calls:
 *
 *   GET /api/calls/            — org-wide, but returns whole AudioCall rows
 *                                (full transcript + processed_data per call),
 *                                with no telecaller name, no lead name, no
 *                                score, no date filter and no total. Unusable
 *                                as a table.
 *   GET /api/telecallers/performance/{id}/calls
 *                              — exactly the row this table needs
 *                                (lead, duration, verdict, score, has_audio),
 *                                windowed by start/end and properly paginated
 *                                with skip/limit/total — but for ONE
 *                                telecaller at a time.
 *
 * So "All telecallers" is assembled here: ask each telecaller for their top
 * `needed` rows, merge, sort by time, slice the page. That is CORRECT, not an
 * approximation — the global top N is always a subset of the union of each
 * telecaller's own top N. `total` is the sum of the per-telecaller totals,
 * which is the real org-wide count for the window.
 *
 * Two honest consequences, both surfaced in the UI rather than hidden:
 *   1. Deep paging across everyone costs one request per telecaller per 100
 *      rows, so "All telecallers" is capped at FANOUT_ROW_CAP rows. Pick a
 *      telecaller (or narrow the dates) to page past it — that path is a
 *      single properly-paginated request per page.
 *   2. The per-telecaller endpoint is strictly role == "telecaller", so a call
 *      attributed to nobody (or to a founder/admin account) is not listed.
 *
 * If an org-wide endpoint ever lands, `fetchPage` below is the only thing that
 * has to change.
 * ------------------------------------------------------------------------- */

const PAGE_SIZE = 25;
/** The server clamps `limit` to 100 (telecallers.call_log), so that is the
 *  largest useful page to ask any one telecaller for. */
const BACKEND_MAX_LIMIT = 100;
/** How deep "All telecallers" will page before asking you to narrow down. */
const FANOUT_ROW_CAP = 250;

const ALL_TELECALLERS = "__all__";

type Row = TelecallerCallRow & { telecaller_id: string; telecaller_name: string };
type Person = { id: string; name: string };

// NULLABLE: a call keeps its timestamp only once the recording is ingested —
// an in-flight upload has none yet, so never hand this to `new Date()`.
function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Newest first; a row with no timestamp sorts to the bottom rather than
 *  to 1970. */
function byNewest(a: Row, b: Row) {
  const at = a.timestamp ? Date.parse(a.timestamp) : Number.NEGATIVE_INFINITY;
  const bt = b.timestamp ? Date.parse(b.timestamp) : Number.NEGATIVE_INFINITY;
  return bt - at;
}

/** Every row one telecaller has in the window, down to `needed`, following
 *  skip/limit until the server says there are no more. */
async function fetchPerson(person: Person, range: DateRange, needed: number) {
  const rows: Row[] = [];
  let total = 0;
  for (let skip = 0; skip < needed; skip += BACKEND_MAX_LIMIT) {
    const res = await telecallersApi.callLog(person.id, {
      start: range.start,
      end: range.end,
      skip,
      limit: Math.min(BACKEND_MAX_LIMIT, needed - skip),
    });
    total = res.total;
    rows.push(
      ...res.calls.map((c) => ({ ...c, telecaller_id: person.id, telecaller_name: person.name }))
    );
    if (res.calls.length === 0 || rows.length >= res.total) break;
  }
  return { rows, total };
}

type PageResult = { rows: Row[]; total: number; failed: number };

async function fetchPage(people: Person[], range: DateRange, page: number): Promise<PageResult> {
  if (people.length === 0) return { rows: [], total: 0, failed: 0 };

  // One telecaller: no merging needed, so this is a plain server-side page.
  if (people.length === 1) {
    const person = people[0]!;
    const res = await telecallersApi.callLog(person.id, {
      start: range.start,
      end: range.end,
      skip: page * PAGE_SIZE,
      limit: PAGE_SIZE,
    });
    const rows = res.calls.map((c) => ({
      ...c,
      telecaller_id: person.id,
      telecaller_name: person.name,
    }));
    return { rows, total: res.total, failed: 0 };
  }

  const needed = Math.min((page + 1) * PAGE_SIZE, FANOUT_ROW_CAP);
  const settled = await Promise.allSettled(people.map((p) => fetchPerson(p, range, needed)));

  // One telecaller's fetch failing shouldn't blank the whole table — show what
  // came back and say plainly that it is incomplete.
  const ok = settled.filter((s) => s.status === "fulfilled").map((s) => s.value);
  const failed = settled.length - ok.length;
  if (ok.length === 0) {
    const first = settled[0];
    throw first && first.status === "rejected" ? first.reason : new Error("Failed to load calls");
  }

  const merged = ok.flatMap((r) => r.rows).sort(byNewest);
  return {
    rows: merged.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    total: ok.reduce((sum, r) => sum + r.total, 0),
    failed,
  };
}

export default function AllCallsPage() {
  const router = useRouter();

  const [people, setPeople] = useState<Person[] | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const [telecallerId, setTelecallerId] = useState<string>(ALL_TELECALLERS);
  // Filled in on mount, not at module scope: `new Date()` during a prerender
  // and again in the browser is a hydration mismatch. Matches the default the
  // Attendance page uses.
  const [dateRange, setDateRange] = useState<DateRange | null>(null);
  const [page, setPage] = useState(0);

  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guards against an out-of-order response overwriting a newer one when the
  // founder changes filter or page faster than the fan-out resolves.
  const requestId = useRef(0);

  useEffect(() => {
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    setDateRange({ start: toISO(start), end: toISO(now) });
  }, []);

  // The roster is what "all telecallers" means, so it is fetched once and
  // retried on its own — a failure here isn't the same thing as a call-log
  // failure, and saying so is the difference between "we're broken" and
  // "you have no telecallers".
  const loadRoster = useCallback(() => {
    teamApi
      .list()
      .then((members) => {
        setRosterError(null);
        setPeople(
          members
            .filter((m) => m.role === "telecaller")
            .map((m) => ({ id: m.id, name: m.name }))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      })
      .catch((e) => {
        setPeople([]);
        setRosterError(e instanceof ApiError ? e.message : "Couldn't load your telecallers");
      });
  }, []);

  useEffect(loadRoster, [loadRoster]);

  const load = useCallback(() => {
    if (!dateRange || people === null) return;
    const selected =
      telecallerId === ALL_TELECALLERS ? people : people.filter((p) => p.id === telecallerId);

    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    fetchPage(selected, dateRange, page)
      .then((res) => {
        if (id !== requestId.current) return;
        setRows(res.rows);
        setTotal(res.total);
        setFailed(res.failed);
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setRows([]);
        setTotal(0);
        setError(e instanceof ApiError ? e.message : "Failed to load calls");
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [dateRange, people, telecallerId, page]);

  useEffect(load, [load]);

  function changeFilter(next: () => void) {
    setPage(0); // a filter change invalidates whatever page you were on
    next();
  }

  const isFannedOut = telecallerId === ALL_TELECALLERS && (people?.length ?? 0) > 1;
  const reachableTotal = isFannedOut ? Math.min(total, FANOUT_ROW_CAP) : total;
  const lastPage = Math.max(0, Math.ceil(reachableTotal / PAGE_SIZE) - 1);
  const atFanoutCeiling = isFannedOut && total > FANOUT_ROW_CAP && page >= lastPage;
  const first = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const last = page * PAGE_SIZE + rows.length;

  const noTelecallers = people !== null && people.length === 0 && !rosterError;

  return (
    <div className="pb-10">
      <PageHeader
        title="All Calls"
        description="Every call your telecallers logged, newest first"
        action={
          <>
            <label className="sr-only" htmlFor="telecaller-filter">
              Filter by telecaller
            </label>
            <select
              id="telecaller-filter"
              value={telecallerId}
              onChange={(e) => changeFilter(() => setTelecallerId(e.target.value))}
              disabled={people === null || people.length === 0}
              className="h-[34px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value={ALL_TELECALLERS}>All telecallers</option>
              {(people ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {dateRange && (
              <DateRangePicker
                value={dateRange}
                onChange={(r) => changeFilter(() => setDateRange(r))}
              />
            )}
          </>
        }
      />

      {rosterError && (
        <div
          role="alert"
          className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:mx-6 lg:mx-8"
        >
          <p>{rosterError}</p>
          <p className="mt-0.5">
            Without the telecaller list this page can&apos;t assemble the call log.{" "}
            <button className="font-semibold underline" onClick={loadRoster}>
              Retry
            </button>
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-4 mt-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6 lg:mx-8"
        >
          {error} —{" "}
          <button className="font-semibold underline" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {failed > 0 && !error && (
        <div
          role="status"
          className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:mx-6 lg:mx-8"
        >
          {failed} telecaller{failed === 1 ? "'s" : "s'"} calls couldn&apos;t be loaded, so this
          list and the count below are incomplete.{" "}
          <button className="font-semibold underline" onClick={load}>
            Retry
          </button>
        </div>
      )}

      <div className="mt-4 px-4 sm:px-6 lg:px-8">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                Call log
                <InfoTip
                  label="What this list covers"
                  text="Every call recorded against a telecaller account in the selected window. Score is the telecaller's handling score for that call (out of 110), not the lead's quality — a call that hasn't finished analysis has no score yet. Calls with no telecaller attached to them are not listed here."
                />
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {loading
                  ? "Loading…"
                  : total === 0
                    ? "No calls in this range"
                    : `${total.toLocaleString("en-IN")} call${total === 1 ? "" : "s"} in range`}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2 p-5">
              <Skeleton block className="h-10 w-full" />
              <Skeleton block className="h-10 w-full" />
              <Skeleton block className="h-10 w-full" />
              <Skeleton block className="h-10 w-full" />
            </div>
          ) : error ? (
            // The banner above already said the fetch failed — don't follow it
            // with an empty state that reads as "nobody called anyone".
            null
          ) : noTelecallers ? (
            <div className="px-5 py-12 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                <PhoneCall className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-900">No telecallers yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                Calls appear here once a telecaller account exists and starts logging them from
                the mobile app.
              </p>
              <Link href="/dashboard/team" className="mt-4 inline-block">
                <Button size="sm">Invite a telecaller</Button>
              </Link>
            </div>
          ) : rows.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                <PhoneCall className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-900">No calls in this range</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                {/* Range-aware: "no calls yet" would be wrong for what is
                    really "none inside the window you picked". */}
                Nothing between {dateRange?.start} and {dateRange?.end}
                {telecallerId !== ALL_TELECALLERS ? " for this telecaller" : ""}. Widen the dates,
                or check that recordings are uploading from the mobile app.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-5 py-3">Telecaller</th>
                      <th scope="col" className="px-3 py-3">Lead</th>
                      <th scope="col" className="px-3 py-3">Date &amp; time</th>
                      <th scope="col" className="px-3 py-3">Duration</th>
                      <th scope="col" className="px-3 py-3">Verdict</th>
                      <th scope="col" className="px-5 py-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((c) => (
                      <tr
                        key={c.call_id}
                        onClick={() => router.push(`/dashboard/calls/detail?id=${c.call_id}`)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-5 py-3 font-medium text-slate-700">{c.telecaller_name}</td>
                        <td className="px-3 py-3">
                          <span className="flex items-center gap-1.5 font-medium text-slate-900">
                            {c.lead_name}
                            {c.has_audio && (
                              <PlayCircle
                                className="size-3.5 text-emerald-600"
                                aria-label="Recording available"
                              />
                            )}
                          </span>
                          {c.phone && (
                            <span className="block font-mono text-xs text-slate-500">{c.phone}</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600">
                          {fmtDateTime(c.timestamp)}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600">
                          {c.duration_label ?? "—"}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium",
                              VERDICT_TONE[c.lead_verdict ?? ""] ?? "bg-slate-100 text-slate-600"
                            )}
                          >
                            {c.lead_verdict ?? "Unscored"}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {c.total_score == null ? (
                            <span className="text-xs text-slate-400">Not scored</span>
                          ) : (
                            <span className="font-mono font-bold text-slate-700">
                              {c.total_score}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
                <p className="text-xs text-slate-500">
                  Showing {first.toLocaleString("en-IN")}–{last.toLocaleString("en-IN")} of{" "}
                  {total.toLocaleString("en-IN")}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={page >= lastPage || last >= reachableTotal}
                  >
                    Next
                  </Button>
                </div>
              </div>

              {atFanoutCeiling && (
                <p className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
                  Showing the most recent {FANOUT_ROW_CAP} of {total.toLocaleString("en-IN")} calls
                  across everyone. Pick a single telecaller above, or narrow the dates, to page
                  through the rest.
                </p>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
