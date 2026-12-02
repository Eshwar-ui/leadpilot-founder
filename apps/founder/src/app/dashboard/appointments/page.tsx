"use client";

// Visits and meetings (PRD P1 R14). A booking holds no money: revenue and the
// client's last visit only change when the outcome is logged as Attended.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiError,
  appointmentsApi,
  leadsApi,
  type Appointment,
  type AppointmentList,
  type AppointmentStatus,
  type BoardLead,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: "Scheduled",
  confirmed: "Confirmed",
  attended: "Attended",
  no_show: "No-show",
  cancelled: "Cancelled",
};

const STATUS_TONE: Record<AppointmentStatus, string> = {
  scheduled: "bg-slate-100 text-slate-700",
  confirmed: "bg-blue-50 text-blue-700",
  attended: "bg-emerald-50 text-emerald-700",
  no_show: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-500 line-through",
};

type View = "upcoming" | "past";

function localInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function when(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
}

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function AppointmentsPage() {
  const [view, setView] = useState<View>("upcoming");
  const [data, setData] = useState<AppointmentList | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const now = new Date();
    const params =
      view === "upcoming"
        ? { start: new Date(now.getTime() - 6 * 3600_000).toISOString(), status: "scheduled,confirmed" }
        : // Closed-out bookings, whatever time they were booked for: a visit
          // booked for tomorrow but attended today belongs here.
          { start: new Date(now.getTime() - 30 * 86400_000).toISOString(), status: "attended,no_show,cancelled" };
    appointmentsApi
      .list(params)
      .then((d) => {
        setError(null);
        setData(d);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load visits")));
  }, [view]);

  useEffect(() => {
    load();
  }, [load]);

  const items = useMemo(() => {
    const list = data?.appointments ?? [];
    return view === "past" ? [...list].reverse() : list;
  }, [data, view]);

  const stats = data?.last_30_days;

  return (
    <div className="pb-10">
      <PageHeader
        title="Visits & Meetings"
        description="Book visits for prospects or clients. Revenue counts only once a visit is marked attended."
      />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MiniStat label="Attended (30 days)" value={stats ? String(stats.attended) : "…"} />
          <MiniStat label="No-shows" value={stats ? String(stats.no_show) : "…"} tone={stats?.no_show ? "text-red-700" : undefined} />
          <MiniStat label="Cancelled" value={stats ? String(stats.cancelled) : "…"} />
          <MiniStat
            label="No-show rate"
            value={stats ? (stats.no_show_rate == null ? "—" : `${Math.round(stats.no_show_rate * 100)}%`) : "…"}
          />
        </div>

        <BookingForm onBooked={load} />

        <Card>
          <CardHeader
            title={view === "upcoming" ? "Upcoming" : "Last 30 days"}
            description={view === "upcoming" ? "Telecallers get a push 24 hours and 2 hours before each visit." : undefined}
            action={
              <div className="flex rounded-lg border border-slate-200 p-0.5" role="tablist" aria-label="Which visits">
                {(["upcoming", "past"] as View[]).map((v) => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => setView(v)}
                    className={cn("rounded-md px-3 py-1 text-xs font-semibold", view === v ? "bg-slate-900 text-white" : "text-slate-600")}
                  >
                    {v === "upcoming" ? "Upcoming" : "Past"}
                  </button>
                ))}
              </div>
            }
          />
          <div className="p-5">
            {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
            {!data ? (
              <Skeleton block className="h-24 w-full" />
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                {view === "upcoming" ? "No visits booked. Book one above." : "No visits in the last 30 days."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((a) => (
                  <AppointmentRow key={a.id} a={a} onChanged={load} />
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className={cn("text-2xl font-bold tabular text-slate-900", tone)}>{value}</span>
    </Card>
  );
}

function BookingForm({ onBooked }: { onBooked: () => void }) {
  const [leads, setLeads] = useState<BoardLead[]>([]);
  const [query, setQuery] = useState("");
  const [leadId, setLeadId] = useState("");
  const [at, setAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(11, 0, 0, 0);
    return localInputValue(d);
  });
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    leadsApi.board().then((b) => setLeads(b.leads)).catch(() => setLeads([]));
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leads.slice(0, 8);
    return leads.filter((l) => l.name.toLowerCase().includes(q) || (l.phone ?? "").includes(q)).slice(0, 8);
  }, [leads, query]);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    if (!leadId) {
      setMsg({ ok: false, text: "Pick a lead first." });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await appointmentsApi.book(leadId, new Date(at).toISOString(), notes);
      setMsg({ ok: true, text: "Visit booked" });
      setNotes("");
      setLeadId("");
      setQuery("");
      onBooked();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't book that visit") });
    } finally {
      setSaving(false);
    }
  }

  const chosen = leads.find((l) => l.id === leadId);

  return (
    <Card>
      <CardHeader title="Book a visit" />
      <form onSubmit={book} className="grid gap-3 p-5 md:grid-cols-[2fr_1fr_2fr_auto] md:items-end">
        <div className="relative min-w-0">
          <label htmlFor="book-lead" className="mb-1 block text-xs font-semibold text-slate-600">Lead</label>
          <input
            id="book-lead"
            className="input"
            placeholder="Search name or phone"
            value={chosen ? `${chosen.name} · ${chosen.phone ?? ""}` : query}
            onChange={(e) => {
              setLeadId("");
              setQuery(e.target.value);
            }}
            autoComplete="off"
          />
          {!chosen && query && (
            <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {matches.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matching leads</li>}
              {matches.map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setLeadId(l.id)} className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                    {l.name} <span className="text-slate-500">{l.phone}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label htmlFor="book-at" className="mb-1 block text-xs font-semibold text-slate-600">When</label>
          <input id="book-at" type="datetime-local" required className="input" value={at} onChange={(e) => setAt(e.target.value)} />
        </div>
        <div>
          <label htmlFor="book-notes" className="mb-1 block text-xs font-semibold text-slate-600">Notes (optional)</label>
          <input id="book-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Consultation for hair PRP" />
        </div>
        <Button type="submit" disabled={saving}>{saving ? "Booking…" : "Book visit"}</Button>
      </form>
      {msg && <p role="status" className={cn("px-5 pb-4 text-sm font-medium", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
    </Card>
  );
}

function AppointmentRow({ a, onChanged }: { a: Appointment; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [askAmount, setAskAmount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = a.status === "scheduled" || a.status === "confirmed";

  async function set(status: AppointmentStatus, extra: { amount?: number | null } = {}) {
    setBusy(true);
    setError(null);
    try {
      await appointmentsApi.setStatus(a.id, status, extra);
      setAskAmount(false);
      onChanged();
    } catch (e) {
      setError(errMsg(e, "Couldn't update that visit"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/dashboard/leads/detail?id=${a.lead_id}`} className="font-semibold text-slate-900 hover:text-primary-700">
            {a.lead_name}
          </Link>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TONE[a.status])}>{STATUS_LABEL[a.status]}</span>
          {a.is_client === false && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Prospect</span>}
        </div>
        <p className="mt-0.5 text-sm text-slate-600">
          <span className="tabular">{when(a.scheduled_at)}</span>
          {a.lead_phone ? ` · ${a.lead_phone}` : ""}
          {a.notes ? ` · ${a.notes}` : ""}
          {a.booked_by ? ` · booked by ${a.booked_by}` : ""}
        </p>
        {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2">
          {askAmount ? (
            <>
              <label htmlFor={`amt-${a.id}`} className="text-xs text-slate-600">Paid (₹)</label>
              <input id={`amt-${a.id}`} type="number" min={0} className="input h-8 w-28 py-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Button size="sm" disabled={busy} onClick={() => set("attended", { amount: amount === "" ? null : Number(amount) })}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setAskAmount(false)}>Back</Button>
            </>
          ) : (
            <>
              {a.status === "scheduled" && <Button size="sm" variant="outline" disabled={busy} onClick={() => set("confirmed")}>Confirm</Button>}
              <Button size="sm" disabled={busy} onClick={() => setAskAmount(true)}>Attended</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => set("no_show")}>No-show</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => set("cancelled")}>Cancel</Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
