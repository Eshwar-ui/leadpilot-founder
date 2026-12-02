"use client";

// Lead Sources (PRD P0 R1a). Two ways leads arrive without anyone typing them:
//   * Google Sheet: we read the sheet every few minutes. The founder shares it
//     (Viewer) with our service account; no OAuth, no script in the sheet.
//   * Webhook: a website form, Zapier or Make posts to a signed URL.
// Every captured row goes through the same dedupe, assignment and DND rules
// as a lead added by hand.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Copy } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, leadSourcesApi, type LeadSourceRow, type SheetPreview } from "@/lib/api";
import { cn } from "@/lib/utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function ago(iso: string | null) {
  if (!iso) return "never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h ago` : new Date(iso).toLocaleDateString("en-IN");
}

function CopyText({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded bg-slate-100 px-2 py-1 text-xs text-slate-800" title={value}>{value}</code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Copy ${label}`}
        onClick={() => {
          navigator.clipboard?.writeText(value).then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1500);
          }).catch(() => undefined);
        }}
      >
        <Copy className="size-3.5" /> {done ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export default function LeadSourcesPage() {
  const [sources, setSources] = useState<LeadSourceRow[] | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    leadSourcesApi
      .list()
      .then((r) => {
        setError(null);
        setSources(r.sources);
        setEmail(r.service_account_email);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load lead sources")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="pb-10">
      <div className="px-4 pt-6 sm:px-6 lg:px-8">
        <Link href="/dashboard/settings" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-primary-600">
          <ArrowLeft className="size-3.5" /> Settings
        </Link>
      </div>
      <PageHeader title="Lead Sources" description="Leads that arrive here are deduplicated, assigned and checked against your do-not-call list automatically." />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <ConnectSheet email={email} onCreated={load} />
        <Card>
          <CardHeader title="Connected sources" description="A source that stops delivering looks just like a slow week, so check the last sync here." />
          <div className="grid gap-3 p-5">
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {!sources ? (
              <Skeleton block className="h-24 w-full" />
            ) : sources.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No sources yet. Connect a Google Sheet above.</p>
            ) : (
              sources.map((s) => <SourceRow key={s.id} s={s} onChanged={load} />)
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** #4: the one step people get stuck on, said plainly, with the address to copy. */
function ShareHelp({ email, sheetUrl, problem }: { email: string | null; sheetUrl?: string; problem?: boolean }) {
  return (
    <div className={cn("grid gap-2 rounded-lg p-4 text-sm", problem ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700")}>
      <p className="font-semibold">{problem ? "We couldn't read the sheet. Share it with Lead Pilot:" : "Before you check: share the sheet with Lead Pilot"}</p>
      <ol className="grid gap-1 pl-5 [list-style:decimal]">
        <li>Open the sheet{sheetUrl ? <> (<a href={sheetUrl} target="_blank" rel="noreferrer" className="underline">open it</a>)</> : null} and click <b>Share</b> (top right).</li>
        <li>Paste this address, set it to <b>Viewer</b>, untick &ldquo;Notify people&rdquo;, and click <b>Share</b>:</li>
      </ol>
      {email ? (
        <CopyText value={email} label="Lead Pilot's sheet reader address" />
      ) : (
        <p className="text-xs">The server has no Google reader account yet. Ask your administrator.</p>
      )}
      <p className="text-xs opacity-80">Viewer is enough: Lead Pilot only reads new rows, it never edits your sheet.</p>
    </div>
  );
}

const FIELD_LABELS: { key: "name" | "phone" | "reason" | "source"; label: string; required?: boolean }[] = [
  { key: "name", label: "Lead name", required: true },
  { key: "phone", label: "Phone number", required: true },
  { key: "reason", label: "Notes / enquiry" },
  { key: "source", label: "Lead source" },
];

/** #3: check the sheet first, then pick columns from its real headers. */
function ConnectSheet({ email, onCreated }: { email: string | null; onCreated: () => void }) {
  const [url, setUrl] = useState("");
  const [tab, setTab] = useState("");
  const [preview, setPreview] = useState<SheetPreview | null>(null);
  const [cols, setCols] = useState<Record<string, string>>({ name: "", phone: "", reason: "", source: "" });
  const [label, setLabel] = useState("");
  const [importExisting, setImportExisting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function check(nextTab?: string) {
    setChecking(true);
    setCheckError(null);
    setMsg(null);
    try {
      const p = await leadSourcesApi.preview({ spreadsheet_url: url.trim(), ...(nextTab ?? tab ? { sheet_name: nextTab ?? tab } : {}) });
      setPreview(p);
      setTab(p.sheet_name ?? "");
      setCols({
        name: p.suggested_map.name ?? "",
        phone: p.suggested_map.phone ?? "",
        reason: p.suggested_map.reason ?? "",
        // Source guesses are unreliable ("Which Channel Responded?"), so start blank.
        source: "",
      });
      setLabel((l) => l || p.sheet_name || p.spreadsheet_title || "Google Sheet");
    } catch (e) {
      setPreview(null);
      setCheckError(errMsg(e, "Couldn't read that sheet"));
    } finally {
      setChecking(false);
    }
  }

  async function connect() {
    if (!preview) return;
    setSaving(true);
    setMsg(null);
    try {
      const fieldMap = Object.fromEntries(
        Object.entries(cols).filter(([, header]) => header).map(([field, header]) => [header, field])
      );
      await leadSourcesApi.create({
        label: label || "Google Sheet",
        kind: "google_sheets",
        config: { spreadsheet_url: url.trim(), ...(tab ? { sheet_name: tab } : {}), header_row: 1, import_existing: importExisting },
        field_map: fieldMap,
      });
      setMsg({ ok: true, text: importExisting ? "Connected. Existing rows are importing now." : "Connected. New rows will arrive within a few minutes." });
      setPreview(null);
      setUrl("");
      setTab("");
      setLabel("");
      onCreated();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't connect that sheet") });
    } finally {
      setSaving(false);
    }
  }

  const missing = FIELD_LABELS.filter((f) => f.required && !cols[f.key]).map((f) => f.label);
  const shown = preview ? Array.from(new Set(Object.values(cols).filter(Boolean))) : [];

  return (
    <Card>
      <CardHeader title="Connect a Google Sheet" description="New rows at the bottom of the sheet become leads within a few minutes." />
      <div className="grid gap-4 p-5">
        <ShareHelp email={email} sheetUrl={url.startsWith("https://") ? url : undefined} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void check();
          }}
          className="grid gap-3 md:grid-cols-[3fr_2fr_auto] md:items-end"
        >
          <div className="min-w-0">
            <label htmlFor="src-url" className="mb-1 block text-xs font-semibold text-slate-600">1. Google Sheet link</label>
            <input id="src-url" required className="input" value={url}
              onChange={(e) => { setUrl(e.target.value); setPreview(null); setCheckError(null); }}
              placeholder="https://docs.google.com/spreadsheets/d/…" />
          </div>
          <div>
            <label htmlFor="src-tab" className="mb-1 block text-xs font-semibold text-slate-600">Tab</label>
            {preview && preview.tabs.length > 0 ? (
              <select id="src-tab" className="input" value={tab} onChange={(e) => { setTab(e.target.value); void check(e.target.value); }}>
                {preview.tabs.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            ) : (
              <input id="src-tab" className="input" value={tab} onChange={(e) => setTab(e.target.value)} placeholder="First tab" />
            )}
          </div>
          <Button type="submit" className="whitespace-nowrap" disabled={checking || !url.trim()}>
            {checking ? "Checking…" : preview ? "Check again" : "Check sheet"}
          </Button>
        </form>

        {checkError && (
          <div role="alert" className="grid gap-3">
            <p className="text-sm font-medium text-red-700">{checkError}</p>
            {/(403|share|permission)/i.test(checkError) && <ShareHelp email={email} sheetUrl={url} problem />}
          </div>
        )}

        {preview && (
          <div className="grid gap-4 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
            <p className="text-sm text-emerald-800">
              <b>Connected to &ldquo;{preview.spreadsheet_title}&rdquo;.</b> {preview.data_rows} rows in &ldquo;{preview.sheet_name}&rdquo;.
            </p>
            <fieldset className="grid gap-3 md:grid-cols-4">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">2. Which column holds each field?</legend>
              {FIELD_LABELS.map((f) => (
                <div key={f.key}>
                  <label htmlFor={`col-${f.key}`} className="mb-1 block text-xs font-semibold text-slate-600">
                    {f.label}{f.required ? " *" : ""}
                  </label>
                  <select id={`col-${f.key}`} className="input" value={cols[f.key]} onChange={(e) => setCols({ ...cols, [f.key]: e.target.value })}>
                    <option value="">{f.required ? "Choose a column" : "Not used"}</option>
                    {preview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </fieldset>

            {shown.length > 0 && preview.sample_rows.length > 0 && (
              <div className="overflow-x-auto">
                <p className="mb-1 text-xs font-semibold text-slate-600">How the first rows will come in</p>
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      {FIELD_LABELS.filter((f) => cols[f.key]).map((f) => <th key={f.key} className="py-1.5 pr-3 font-medium">{f.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sample_rows.map((r, i) => (
                      <tr key={i} className="border-b border-slate-100">
                        {FIELD_LABELS.filter((f) => cols[f.key]).map((f) => (
                          <td key={f.key} className="max-w-[16rem] truncate py-1.5 pr-3 text-slate-800">{r[cols[f.key]] || <span className="text-slate-400">empty</span>}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="src-label" className="mb-1 block text-xs font-semibold text-slate-600">3. Name for this source</label>
                <input id="src-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
              </div>
              <label className="flex items-start gap-2 self-end text-sm text-slate-700">
                <input id="src-import-existing" type="checkbox" className="mt-1" checked={importExisting} onChange={(e) => setImportExisting(e.target.checked)} />
                <span>
                  Also import the {preview.data_rows} rows already in the sheet. Leave off to take only new rows. Rows already
                  in Lead Pilot are matched by phone, not duplicated.
                </span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" className="whitespace-nowrap" disabled={saving || missing.length > 0} onClick={() => void connect()}>
                {saving ? "Connecting…" : "Connect sheet"}
              </Button>
              {missing.length > 0 && <span className="text-xs text-slate-600">Choose a column for: {missing.join(", ")}</span>}
            </div>
          </div>
        )}
        {msg && <p role="status" className={cn("text-sm font-medium", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
      </div>
    </Card>
  );
}

function SourceRow({ s, onChanged }: { s: LeadSourceRow; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const isSheet = s.kind === "google_sheets";
  const sheetUrl = (s.config?.spreadsheet_url as string) || null;

  async function sync() {
    setBusy(true);
    setResult(null);
    try {
      const r = await leadSourcesApi.sync(s.id);
      setResult(
        r.error
          ? { ok: false, text: r.error }
          : { ok: true, text: `${r.created} new, ${r.re_enquiries} repeat enquiries, ${r.skipped} skipped` }
      );
      onChanged();
    } catch (e) {
      setResult({ ok: false, text: errMsg(e, "Sync failed") });
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    setBusy(true);
    try {
      await leadSourcesApi.update(s.id, { enabled: !s.enabled });
      onChanged();
    } catch (e) {
      setResult({ ok: false, text: errMsg(e, "Couldn't update") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900">{s.label}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{isSheet ? "Google Sheet" : s.kind}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", s.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
              {s.enabled ? "On" : "Paused"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Last sync {ago(s.last_sync_at)}
            {s.sync_cursor ? ` · read up to row ${s.sync_cursor}` : ""}
            {sheetUrl ? " · " : ""}
            {sheetUrl && <a href={sheetUrl} target="_blank" rel="noreferrer" className="underline">open sheet</a>}
          </p>
        </div>
        <div className="flex gap-2">
          {isSheet && <Button size="sm" disabled={busy || !s.enabled} onClick={sync}>{busy ? "Syncing…" : "Sync now"}</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={toggle}>{s.enabled ? "Pause" : "Resume"}</Button>
        </div>
      </div>
      {isSheet && (
        <div className="grid gap-1">
          <span className="text-xs font-semibold text-slate-600">Share the sheet as Viewer with:</span>
          {s.service_account_email ? (
            <CopyText value={s.service_account_email} label="service account email" />
          ) : (
            <p className="text-xs text-amber-700">The server has no Google service account set up yet, so sheets can&apos;t be read. Ask your administrator.</p>
          )}
        </div>
      )}
      {!isSheet && (
        <div className="grid gap-1">
          <span className="text-xs font-semibold text-slate-600">Post leads to:</span>
          <CopyText value={`${API_URL}${s.ingest_path}`} label="webhook URL" />
        </div>
      )}
      {s.last_error && !result && <p role="alert" className="text-xs text-red-700">Last problem: {s.last_error}</p>}
      {result && <p role="status" className={cn("text-xs font-medium", result.ok ? "text-emerald-700" : "text-red-700")}>{result.text}</p>}
    </div>
  );
}
