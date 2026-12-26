"use client";

// Escalations (PRD P0 R5): leads and missed calls nobody acted on in time. A
// row closes itself when the call is made; a founder can also close it here.
// Reading the notification does not close it.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, escalationsApi, teamApi, type EscalationRow, type EscalationType, type TeamMember } from "@/lib/api";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

const TYPE: Record<EscalationType, { label: string; tone: "warning" | "danger" }> = {
  speed_to_lead: { label: "Not called in time", tone: "warning" },
  missed_call: { label: "Missed call", tone: "warning" },
  rechurn_capped: { label: "Reassigned, still uncalled", tone: "danger" },
};

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function when(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function EscalationsPage() {
  const [state, setState] = useState<"open" | "closed">("open");
  const [type, setType] = useState("");
  const [telecallerId, setTelecallerId] = useState("");
  const [page, setPage] = useState(0);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [data, setData] = useState<{ escalations: EscalationRow[]; total: number; open_counts: Record<EscalationType, number> } | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  // Bumped after a close, so the reload uses the filters on screen by then.
  const [reload, setReload] = useState(0);

  const load = useCallback(() => {
    const id = ++requestId.current;
    escalationsApi
      .list({ state, type, telecallerId, skip: page * PAGE_SIZE, limit: PAGE_SIZE })
      .then((r) => {
        if (id !== requestId.current) return;
        setError(null);
        setData(r);
      })
      .catch((e) => id === requestId.current && setError(errMsg(e, "Couldn't load escalations")));
  }, [state, type, telecallerId, page]);

  useEffect(() => {
    load();
  }, [load, reload]);

  useEffect(() => {
    teamApi.list().then((m) => setTeam(m.filter((x) => x.role === "telecaller"))).catch(() => undefined);
  }, []);

  function filter(change: () => void) {
    setPage(0);
    setData(null);
    change();
  }

  async function close(row: EscalationRow) {
    setClosing(row.id);
    setError(null);
    try {
      await escalationsApi.resolve(row.id);
      if (data?.escalations.length === 1 && page > 0) setPage(page - 1);
      else setReload((n) => n + 1);
    } catch (e) {
      setError(errMsg(e, "Couldn't close that escalation"));
    } finally {
      setClosing(null);
    }
  }

  const openTotal = data ? Object.values(data.open_counts).reduce((a, b) => a + b, 0) : null;

  return (
    <div className="pb-10">
      <PageHeader
        title="Escalations"
        description="Leads and missed calls nobody acted on in time. Each one closes by itself once the call is made."
        action={
          <Link href="/dashboard/settings/alerts" className="shrink-0 whitespace-nowrap text-sm font-semibold text-primary-700 hover:underline">
            Change time limits
          </Link>
        }
      />
      <div className="mt-6 px-4 sm:px-6 lg:px-8">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-5">
            <div className="flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="Show">
              {(["open", "closed"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={state === s}
                  onClick={() => state !== s && filter(() => setState(s))}
                  className={cn("rounded-md px-3 py-1 text-xs font-semibold", state === s ? "bg-slate-900 text-white" : "text-slate-600")}
                >
                  {s === "open" ? `Open${openTotal === null ? "" : ` (${openTotal})`}` : "Closed"}
                </button>
              ))}
            </div>
            <select aria-label="Type" className="input w-auto" value={type} onChange={(e) => filter(() => setType(e.target.value))}>
              <option value="">All types</option>
              {Object.entries(TYPE).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <select aria-label="Telecaller" className="input w-auto" value={telecallerId} onChange={(e) => filter(() => setTelecallerId(e.target.value))}>
              <option value="">All telecallers</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="px-5 pt-4 text-sm text-red-700">
              {error} <button className="font-semibold underline" onClick={load}>Retry</button>
            </p>
          )}
          {!data ? (
            !error && <div className="p-5"><Skeleton block className="h-32 w-full" /></div>
          ) : data.escalations.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              {state === "closed" ? "No closed escalations match." : type || telecallerId ? "Nothing open matches these filters." : "Nothing is waiting. Every lead and missed call was handled in time."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.escalations.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {r.lead_id ? (
                        <Link href={`/dashboard/leads/detail?id=${r.lead_id}`} className="text-sm font-semibold text-slate-900 hover:text-primary-700 hover:underline">
                          {r.lead_name ?? r.phone ?? "Lead"}
                        </Link>
                      ) : (
                        <span className="text-sm font-semibold text-slate-900">{r.phone ?? "Unknown number"}</span>
                      )}
                      <Badge tone={TYPE[r.type].tone}>{TYPE[r.type].label}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{r.message}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {r.telecaller_name ?? "Unassigned"} · raised {when(r.raised_at)}
                      {r.resolved_at && ` · closed ${when(r.resolved_at)} ${r.resolved_by ? `by ${r.resolved_by}` : "automatically"}`}
                    </p>
                  </div>
                  {!r.resolved_at && (
                    <Button variant="outline" size="sm" disabled={closing === r.id} onClick={() => close(r)}>
                      {closing === r.id ? "Closing…" : "Close"}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data && data.total > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
              <p className="text-xs text-slate-500">
                {page * PAGE_SIZE + 1} to {page * PAGE_SIZE + data.escalations.length} of {data.total}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={(page + 1) * PAGE_SIZE >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
