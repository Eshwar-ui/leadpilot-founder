"use client";

// Ad Spend & ROI (PRD P1 R16 + R17). "Campaign" here means money spent BUYING
// leads on Meta and Google, never a calling list. Every figure on this page
// comes from the backend; nothing is estimated in the browser.

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { DateRangePicker, type DateRange } from "@/components/ui/DateRangePicker";
import {
  ApiError,
  adConnectionsApi,
  adSpendApi,
  type AdConnection,
  type AdPlatform,
  type ConversionUploadRow,
  type RoiReport,
  type SpeedReport,
  type SpendRow,
} from "@/lib/api";
import { cn, formatINR } from "@/lib/utils";

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function minutes(m: number | null) {
  if (m == null) return "—";
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 24 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
}

function rupees(v: number | null) {
  return v == null ? "—" : `₹${formatINR(v)}`;
}

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function AdSpendPage() {
  const [range, setRange] = useState<DateRange>({ start: isoDaysAgo(29), end: isoDaysAgo(0) });
  const [roi, setRoi] = useState<RoiReport | null>(null);
  const [speed, setSpeed] = useState<SpeedReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(() => {
    Promise.all([adSpendApi.roi(range.start, range.end), adSpendApi.speed(range.start, range.end)])
      .then(([r, s]) => {
        setError(null);
        setRoi(r);
        setSpeed(s);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load the report")));
  }, [range]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  return (
    <div className="pb-10">
      <PageHeader
        title="Ad Spend & ROI"
        description="What each lead source costs, how fast your team calls its leads, and what it earns back."
        action={<DateRangePicker value={range} onChange={setRange} />}
      />
      {error && (
        <p role="alert" className="mx-4 mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6 lg:mx-8">
          {error}
        </p>
      )}
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <RoiCard roi={roi} />
        <SpeedCard speed={speed} />
        <SpendEntries onChanged={loadReports} />
        <ConversionsCard />
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-slate-200 p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className="text-2xl font-bold tabular text-slate-900">{value}</span>
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  );
}

function RoiCard({ roi }: { roi: RoiReport | null }) {
  return (
    <Card>
      <CardHeader
        title="Return by lead source"
        description={
          roi
            ? `Cost per close appears once a source has ${roi.min_closes_for_cost_per_close} or more closed deals in the range.`
            : undefined
        }
      />
      <div className="p-5">
        {!roi ? (
          <Skeleton block className="h-40 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Ad spend" value={rupees(roi.totals.spend)} />
              <Stat label="Revenue won" value={rupees(roi.totals.revenue)} />
              <Stat label="Return on spend" value={roi.totals.roas == null ? "—" : `${roi.totals.roas}×`} />
              <Stat label="Deals closed" value={String(roi.totals.closed_won)} hint={`${roi.totals.leads} leads in`} />
            </div>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3 text-right">Leads</th>
                    <th className="py-2 pr-3 text-right">Closed</th>
                    <th className="py-2 pr-3 text-right">Revenue</th>
                    <th className="py-2 pr-3 text-right">Spend</th>
                    <th className="py-2 pr-3 text-right">Cost / lead</th>
                    <th className="py-2 pr-3 text-right">Cost / close</th>
                    <th className="py-2 text-right">Return</th>
                  </tr>
                </thead>
                <tbody>
                  {roi.sources.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        No leads, deals or spend in this range.
                      </td>
                    </tr>
                  )}
                  {roi.sources.map((r) => (
                    <tr key={r.source} className="border-b border-slate-100 tabular">
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{r.source}</td>
                      <td className="py-2.5 pr-3 text-right">{r.leads}</td>
                      <td className="py-2.5 pr-3 text-right">{r.closed_won}</td>
                      <td className="py-2.5 pr-3 text-right">{rupees(r.revenue)}</td>
                      <td className="py-2.5 pr-3 text-right">{r.spend == null ? <span className="text-slate-400">not entered</span> : rupees(r.spend)}</td>
                      <td className="py-2.5 pr-3 text-right">{rupees(r.cost_per_lead)}</td>
                      <td className="py-2.5 pr-3 text-right">
                        {r.cost_per_close_status === "not_enough_data" ? (
                          <span className="text-xs text-slate-400">not enough data</span>
                        ) : (
                          rupees(r.cost_per_close)
                        )}
                      </td>
                      <td className={cn("py-2.5 text-right font-semibold", r.roas != null && r.roas < 1 ? "text-red-700" : "text-emerald-700")}>
                        {r.roas == null ? "—" : `${r.roas}×`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function SpeedCard({ speed }: { speed: SpeedReport | null }) {
  return (
    <Card>
      <CardHeader
        title="Speed to lead"
        description="Time from a lead being assigned to its first call. Calls from the phone's own dialer count too."
      />
      <div className="p-5">
        {!speed ? (
          <Skeleton block className="h-32 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Median" value={minutes(speed.overall.median_minutes)} />
              <Stat label="Slowest 10%" value={minutes(speed.overall.p90_minutes)} hint="90th percentile" />
              <Stat label="Called" value={String(speed.overall.called)} hint={`of ${speed.overall.leads} assigned`} />
              <Stat label="Never called" value={String(speed.overall.uncalled)} hint="within 14 days of assignment" />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <SpeedTable title="By source" rows={speed.by_source.map((r) => ({ key: r.source, label: r.source, ...r }))} />
              <SpeedTable title="By telecaller" rows={speed.by_telecaller.map((r) => ({ key: r.telecaller_id ?? "none", label: r.name, ...r }))} />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function SpeedTable({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; leads: number; uncalled: number; median_minutes: number | null; p90_minutes: number | null }[];
}) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-1.5 pr-3 font-medium">Name</th>
            <th className="py-1.5 pr-3 text-right font-medium">Median</th>
            <th className="py-1.5 pr-3 text-right font-medium">Slowest 10%</th>
            <th className="py-1.5 text-right font-medium">Never called</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={4} className="py-4 text-center text-slate-500">No assigned leads in this range.</td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-slate-100 tabular">
              <td className="py-2 pr-3 text-slate-900">{r.label}</td>
              <td className="py-2 pr-3 text-right">{minutes(r.median_minutes)}</td>
              <td className="py-2 pr-3 text-right">{minutes(r.p90_minutes)}</td>
              <td className={cn("py-2 text-right", r.uncalled ? "font-semibold text-red-700" : "")}>
                {r.uncalled} / {r.leads}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SpendEntries({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<SpendRow[] | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [form, setForm] = useState({ source: "", campaign_label: "", period_start: isoDaysAgo(29), period_end: isoDaysAgo(0), amount: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    adSpendApi
      .list()
      .then((r) => {
        setRows(r.spend);
        setSources(r.known_sources);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load spend entries")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await adSpendApi.create({
        source: form.source,
        campaign_label: form.campaign_label || null,
        period_start: form.period_start,
        period_end: form.period_end,
        amount: Number(form.amount),
      });
      setForm((f) => ({ ...f, campaign_label: "", amount: "" }));
      load();
      onChanged();
    } catch (err) {
      setError(errMsg(err, "Couldn't save that entry"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await adSpendApi.remove(id);
      load();
      onChanged();
    } catch (err) {
      setError(errMsg(err, "Couldn't delete that entry"));
    }
  }

  return (
    <Card>
      <CardHeader
        title="Ad spend entries"
        description="Enter what you spent per source and period. Use the same source name your leads carry, e.g. Meta Ads."
      />
      <form onSubmit={add} className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label htmlFor="spend-source" className="mb-1 block text-xs font-semibold text-slate-600">Source</label>
          <input id="spend-source" list="spend-sources" required className="input" value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Meta Ads" />
          <datalist id="spend-sources">
            {sources.map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>
        <div>
          <label htmlFor="spend-label" className="mb-1 block text-xs font-semibold text-slate-600">Campaign (optional)</label>
          <input id="spend-label" className="input" value={form.campaign_label}
            onChange={(e) => setForm({ ...form, campaign_label: e.target.value })} />
        </div>
        <div>
          <label htmlFor="spend-from" className="mb-1 block text-xs font-semibold text-slate-600">From</label>
          <input id="spend-from" type="date" required className="input" value={form.period_start}
            onChange={(e) => setForm({ ...form, period_start: e.target.value })} />
        </div>
        <div>
          <label htmlFor="spend-to" className="mb-1 block text-xs font-semibold text-slate-600">To</label>
          <input id="spend-to" type="date" required className="input" value={form.period_end}
            onChange={(e) => setForm({ ...form, period_end: e.target.value })} />
        </div>
        <div>
          <label htmlFor="spend-amount" className="mb-1 block text-xs font-semibold text-slate-600">Amount (₹)</label>
          <div className="flex gap-2">
            <input id="spend-amount" type="number" min={0} required className="input" value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            <Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add"}</Button>
          </div>
        </div>
      </form>
      {error && <p role="alert" className="px-5 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Source</th>
              <th className="py-2 pr-3">Campaign</th>
              <th className="py-2 pr-3">Period</th>
              <th className="py-2 pr-3 text-right">Amount</th>
              <th className="py-2 pr-3">Entered by</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {rows === null && (
              <tr><td colSpan={6} className="py-4"><Skeleton block className="h-8 w-full" /></td></tr>
            )}
            {rows?.length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-slate-500">No spend entered yet. Add your first month above.</td></tr>
            )}
            {rows?.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 tabular">
                <td className="py-2 pr-3 font-medium text-slate-900">{r.source}</td>
                <td className="py-2 pr-3 text-slate-600">{r.campaign_label ?? "—"}</td>
                <td className="py-2 pr-3 text-slate-600">{r.period_start} → {r.period_end}</td>
                <td className="py-2 pr-3 text-right">{rupees(r.amount)}</td>
                <td className="py-2 pr-3 text-slate-600">{r.entered_by ?? "—"}</td>
                <td className="py-2 text-right">
                  <Button variant="ghost" size="sm" onClick={() => remove(r.id)}>Delete</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const PLATFORM_FIELDS: Record<AdPlatform, { config: [string, string][]; secret: [string, string][] }> = {
  meta: {
    config: [["dataset_id", "Dataset (pixel) ID"]],
    secret: [["access_token", "Conversions API access token"]],
  },
  google: {
    config: [
      ["customer_id", "Customer ID"],
      ["conversion_action_id", "Conversion action ID"],
      ["login_customer_id", "Manager account ID (optional)"],
    ],
    secret: [
      ["developer_token", "Developer token"],
      ["client_id", "OAuth client ID"],
      ["client_secret", "OAuth client secret"],
      ["refresh_token", "Refresh token"],
    ],
  },
};

const UPLOAD_TONE: Record<string, string> = {
  sent: "bg-emerald-50 text-emerald-700",
  pending: "bg-slate-100 text-slate-700",
  failed: "bg-red-50 text-red-700",
  skipped: "bg-amber-50 text-amber-700",
};

function ConversionsCard() {
  const [conns, setConns] = useState<AdConnection[] | null>(null);
  const [uploads, setUploads] = useState<ConversionUploadRow[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    adConnectionsApi
      .list()
      .then((r) => {
        setConns(r.connections);
        setUploads(r.uploads);
        setNotes(r.notes);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load ad connections")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function retry(id: string) {
    setError(null);
    try {
      await adConnectionsApi.retry(id);
      load();
    } catch (e) {
      setError(errMsg(e, "Couldn't retry that upload"));
    }
  }

  return (
    <Card>
      <CardHeader
        title="Send closed deals back to Meta and Google"
        description="When a lead is won, its value is reported so the ad platforms optimise for buyers, not form fills."
      />
      <div className="grid gap-5 p-5">
        {notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
            {notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!conns ? (
          <Skeleton block className="h-32 w-full" />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {conns.map((c) => <PlatformForm key={c.platform} conn={c} onSaved={load} />)}
          </div>
        )}
        <div className="overflow-x-auto">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent uploads</h4>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-1.5 pr-3 font-medium">Lead</th>
                <th className="py-1.5 pr-3 font-medium">Platform</th>
                <th className="py-1.5 pr-3 font-medium">Status</th>
                <th className="py-1.5 pr-3 font-medium">Matched by</th>
                <th className="py-1.5 pr-3 font-medium">Detail</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody>
              {uploads.length === 0 && (
                <tr><td colSpan={6} className="py-5 text-center text-slate-500">Nothing reported yet. Uploads start once a platform is connected and switched on.</td></tr>
              )}
              {uploads.map((u) => (
                <tr key={u.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 text-slate-900">{u.lead_name ?? "—"} <span className="tabular text-slate-500">{u.deal_value != null ? rupees(u.deal_value) : ""}</span></td>
                  <td className="py-2 pr-3 capitalize">{u.platform}</td>
                  <td className="py-2 pr-3">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", UPLOAD_TONE[u.status])}>{u.status}</span>
                  </td>
                  <td className="py-2 pr-3 text-slate-600">{u.matched_by === "click_id" ? "Ad click" : u.matched_by === "hashed_contact" ? "Hashed phone" : "—"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-600">{u.last_error ?? (u.skip_reason ? `Skipped: ${u.skip_reason.replace("_", " ")}` : "")}</td>
                  <td className="py-2 text-right">
                    {(u.status === "failed" || u.skip_reason === "disabled") && (
                      <Button variant="ghost" size="sm" onClick={() => retry(u.id)}>Retry</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}

function PlatformForm({ conn, onSaved }: { conn: AdConnection; onSaved: () => void }) {
  const fields = PLATFORM_FIELDS[conn.platform];
  const [config, setConfig] = useState<Record<string, string>>(conn.config);
  const [secret, setSecret] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(conn.enabled);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const title = conn.platform === "meta" ? "Meta (Facebook & Instagram)" : "Google Ads";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const filled = Object.fromEntries(Object.entries(secret).filter(([, v]) => v.trim()));
      await adConnectionsApi.save(conn.platform, {
        enabled,
        config,
        ...(Object.keys(filled).length ? { secret: filled } : {}),
      });
      setSecret({});
      setMsg({ ok: true, text: "Saved" });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't save") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input id={`${conn.platform}-enabled`} type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Reporting on
        </label>
      </div>
      {fields.config.map(([key, label]) => (
        <div key={key}>
          <label htmlFor={`${conn.platform}-${key}`} className="mb-1 block text-xs font-semibold text-slate-600">{label}</label>
          <input id={`${conn.platform}-${key}`} className="input" value={config[key] ?? ""}
            onChange={(e) => setConfig({ ...config, [key]: e.target.value })} />
        </div>
      ))}
      {fields.secret.map(([key, label]) => (
        <div key={key}>
          <label htmlFor={`${conn.platform}-${key}`} className="mb-1 block text-xs font-semibold text-slate-600">{label}</label>
          <input id={`${conn.platform}-${key}`} type="password" autoComplete="off" className="input"
            placeholder={conn.has_secret ? "Saved. Leave blank to keep it." : ""}
            value={secret[key] ?? ""} onChange={(e) => setSecret({ ...secret, [key]: e.target.value })} />
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        {msg && <span className={cn("text-xs font-medium", msg.ok ? "text-emerald-700" : "text-red-700")} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}
