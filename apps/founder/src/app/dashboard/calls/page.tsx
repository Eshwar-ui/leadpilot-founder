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
import { ApiError, orgCallsApi, phoneCallsApi, teamApi, type OrgCallRow, type PhoneCallRow } from "@/lib/api";
import { cn, VERDICT_TONE } from "@/lib/utils";

const PAGE_SIZE = 25;

const ALL_TELECALLERS = "__all__";

const OUTCOME_LABEL: Record<string, string> = {
  no_answer: "No answer",
  busy: "Busy",
  switched_off: "Switched off",
  wrong_number: "Wrong number",
  call_back: "Call back",
  connected: "Connected",
};

const DIRECTION_LABEL: Record<string, string> = { inbound: "Incoming", outbound: "Outgoing", missed: "Missed" };

function fmtSeconds(s: number | null) {
  return s ? `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : "—";
}

type View = "recorded" | "every";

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

  const [view, setView] = useState<View>("recorded");
  const [outcome, setOutcome] = useState("");
  const [phoneRows, setPhoneRows] = useState<PhoneCallRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const [rows, setRows] = useState<OrgCallRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guards against an out-of-order response overwriting a newer one when the
  // founder changes filter or page faster than the server answers.
  const requestId = useRef(0);

  useEffect(() => {
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    setDateRange({ start: toISO(start), end: toISO(now) });
  }, []);

  // Only for the filter: the list itself loads without it.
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
    if (!dateRange) return;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    const filter = {
      telecallerId: telecallerId === ALL_TELECALLERS ? undefined : telecallerId,
      start: dateRange.start,
      end: dateRange.end,
      skip: page * PAGE_SIZE,
      limit: PAGE_SIZE,
    };
    const request =
      view === "every"
        ? phoneCallsApi.list({ ...filter, outcome: outcome || undefined }).then((res) => () => {
            setPhoneRows(res.calls);
            setCounts(res.counts);
            setTotal(res.total);
          })
        : orgCallsApi.list(filter).then((res) => () => {
            setRows(res.calls);
            setTotal(res.total);
          });
    request
      .then((show) => {
        if (id === requestId.current) show();
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setRows([]);
        setPhoneRows([]);
        setTotal(0);
        setError(e instanceof ApiError ? e.message : "Failed to load calls");
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [dateRange, telecallerId, page, view, outcome]);

  useEffect(load, [load]);

  function changeFilter(next: () => void) {
    setPage(0); // a filter change invalidates whatever page you were on
    next();
  }

  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);
  const first = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const shown = view === "every" ? phoneRows.length : rows.length;
  const last = page * PAGE_SIZE + shown;

  const noTelecallers = people !== null && people.length === 0 && !rosterError;

  return (
    <div className="pb-10">
      <PageHeader
        title="All Calls"
        description={view === "every" ? "Every phone call with a lead, recorded or not" : "Every recorded call, newest first"}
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
            You can still see every call, but not filter by telecaller.{" "}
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

      <div className="mt-4 px-4 sm:px-6 lg:px-8">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                Call log
                <InfoTip
                  label="What this list covers"
                  text={view === "every" ? "Every call to or from a lead's number on your telecallers' phones, whether or not it was recorded. Calls with numbers that aren't leads are never shown." : "Every call recorded in the selected window, including calls by founders and admins. Score is the telecaller's handling score for that call (out of 110), not the lead's quality — a call that hasn't finished analysis has no score yet. Outcome is what the telecaller tapped after the call."}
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
            <div className="flex flex-wrap items-center gap-2">
              {view === "every" && (
                <select
                  aria-label="Filter by outcome"
                  value={outcome}
                  onChange={(e) => changeFilter(() => setOutcome(e.target.value))}
                  className="h-[34px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600"
                >
                  <option value="">Any outcome</option>
                  {[...Object.entries(OUTCOME_LABEL), ["none", "No outcome tapped"]].map(([k, label]) => (
                    <option key={k} value={k}>{label} ({counts[k] ?? 0})</option>
                  ))}
                </select>
              )}
              <div role="group" aria-label="Which calls" className="flex rounded-lg border border-slate-200 p-0.5">
                {([["recorded", "Recorded"], ["every", "Every call"]] as [View, string][]).map(([v, label]) => (
                  <button
                    key={v}
                    aria-pressed={view === v}
                    onClick={() => changeFilter(() => setView(v))}
                    className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", view === v ? "bg-primary-50 text-primary-700" : "text-slate-600 hover:text-slate-900")}
                  >
                    {label}
                  </button>
                ))}
              </div>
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
          ) : noTelecallers && shown === 0 ? (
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
          ) : shown === 0 ? (
            <div className="px-5 py-12 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                <PhoneCall className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-900">No calls in this range</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                {/* Range-aware: "no calls yet" would be wrong for what is
                    really "none inside the window you picked". */}
                Nothing between {dateRange?.start} and {dateRange?.end}
                {telecallerId !== ALL_TELECALLERS ? " for this telecaller" : ""}
                {view === "every" && outcome ? " with this outcome" : ""}. Widen the dates, or check that{" "}
                {view === "every" ? "call history is turned on in" : "recordings are uploading from"} the mobile app.
              </p>
            </div>
          ) : (
            <>
              {view === "every" ? <PhoneCallTable rows={phoneRows} /> : <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-5 py-3">Telecaller</th>
                      <th scope="col" className="px-3 py-3">Lead</th>
                      <th scope="col" className="px-3 py-3">Date &amp; time</th>
                      <th scope="col" className="px-3 py-3">Duration</th>
                      <th scope="col" className="px-3 py-3">Outcome</th>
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
                        <td className="px-5 py-3 font-medium text-slate-700">{c.telecaller_name ?? "Unknown"}</td>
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
                        <td className="px-3 py-3 text-slate-600">
                          {c.disposition ? OUTCOME_LABEL[c.disposition] ?? c.disposition : "—"}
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
              </div>}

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
                    disabled={page >= lastPage || last >= total}
                  >
                    Next
                  </Button>
                </div>
              </div>

            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function PhoneCallTable({ rows }: { rows: PhoneCallRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th scope="col" className="px-5 py-3">Telecaller</th>
            <th scope="col" className="px-3 py-3">Lead</th>
            <th scope="col" className="px-3 py-3">Date &amp; time</th>
            <th scope="col" className="px-3 py-3">Direction</th>
            <th scope="col" className="px-3 py-3">Duration</th>
            <th scope="col" className="px-3 py-3">Outcome</th>
            <th scope="col" className="px-5 py-3 text-right">Recording</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="px-5 py-3 font-medium text-slate-700">{c.telecaller_name ?? "Unknown"}</td>
              <td className="px-3 py-3">
                <Link href={`/dashboard/leads/detail?id=${c.lead_id}`} className="font-medium text-slate-900 hover:underline">{c.lead_name}</Link>
                <span className="block font-mono text-xs text-slate-500">{c.phone}</span>
              </td>
              <td className="px-3 py-3 font-mono text-xs text-slate-600">{fmtDateTime(c.called_at)}</td>
              <td className="px-3 py-3 text-slate-600">{DIRECTION_LABEL[c.direction] ?? c.direction}</td>
              <td className="px-3 py-3 font-mono text-xs text-slate-600">{fmtSeconds(c.duration_seconds)}</td>
              <td className="px-3 py-3 text-slate-600">{c.disposition ? OUTCOME_LABEL[c.disposition] ?? c.disposition : "—"}</td>
              <td className="px-5 py-3 text-right">
                {c.audio_call_id && c.has_audio ? (
                  <Link href={`/dashboard/calls/detail?id=${c.audio_call_id}`} className="text-xs font-semibold text-primary-700 hover:underline">Open</Link>
                ) : (
                  <span className="text-xs text-slate-500">None</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
