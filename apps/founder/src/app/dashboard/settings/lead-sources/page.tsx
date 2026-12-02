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
import { ApiError, leadSourcesApi, type LeadSourceRow } from "@/lib/api";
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
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    leadSourcesApi
      .list()
      .then((r) => {
        setError(null);
        setSources(r.sources);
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
        <ConnectSheet onCreated={load} />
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

function ConnectSheet({ onCreated }: { onCreated: () => void }) {
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [tab, setTab] = useState("");
  const [importExisting, setImportExisting] = useState(false);
  const [cols, setCols] = useState({ name: "", phone: "", reason: "", source: "" });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      // Columns the founder names override the built-in guesses for that field.
      const fieldMap = Object.fromEntries(
        Object.entries(cols).filter(([, v]) => v.trim()).map(([field, header]) => [header.trim(), field])
      );
      await leadSourcesApi.create({
        label: label || "Google Sheet",
        kind: "google_sheets",
        config: { spreadsheet_url: url, ...(tab ? { sheet_name: tab } : {}), header_row: 1, import_existing: importExisting },
        ...(Object.keys(fieldMap).length ? { field_map: fieldMap } : {}),
      });
      setMsg({ ok: true, text: "Connected. Now share the sheet with the address shown on the source below, then press Sync now." });
      setLabel("");
      setUrl("");
      setTab("");
      setCols({ name: "", phone: "", reason: "", source: "" });
      onCreated();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't connect that sheet") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Connect a Google Sheet" description="New rows at the bottom of the sheet become leads within a few minutes." />
      <form onSubmit={connect} className="grid gap-4 p-5">
        <ol className="grid gap-1 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          <li><b>1.</b> Paste the sheet link and, if it has several tabs, the tab name.</li>
          <li><b>2.</b> Tell us which columns hold the name and phone, if they aren&apos;t called &ldquo;Name&rdquo; and &ldquo;Phone&rdquo;.</li>
          <li><b>3.</b> Connect, then share the sheet as <b>Viewer</b> with the address shown on the source.</li>
          <li><b>4.</b> Press <b>Sync now</b> to test. After that it syncs on its own every few minutes.</li>
        </ol>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="src-label" className="mb-1 block text-xs font-semibold text-slate-600">Name for this source</label>
            <input id="src-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Velvo Leads Tracker" />
          </div>
          <div>
            <label htmlFor="src-tab" className="mb-1 block text-xs font-semibold text-slate-600">Tab name (optional)</label>
            <input id="src-tab" className="input" value={tab} onChange={(e) => setTab(e.target.value)} placeholder="Velvo Leads Tracker" />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="src-url" className="mb-1 block text-xs font-semibold text-slate-600">Google Sheet link</label>
            <input id="src-url" required className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
          </div>
        </div>
        <fieldset className="grid gap-3 md:grid-cols-4">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Column names in your sheet (leave blank to auto-detect)</legend>
          {([
            ["name", "Lead name column", "Business Name"],
            ["phone", "Phone column", "Phone Number"],
            ["reason", "Notes column", "Comments"],
            ["source", "Source column", ""],
          ] as const).map(([field, lbl, ph]) => (
            <div key={field}>
              <label htmlFor={`col-${field}`} className="mb-1 block text-xs font-semibold text-slate-600">{lbl}</label>
              <input id={`col-${field}`} className="input" value={cols[field]} placeholder={ph}
                onChange={(e) => setCols({ ...cols, [field]: e.target.value })} />
            </div>
          ))}
        </fieldset>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input id="src-import-existing" type="checkbox" className="mt-1" checked={importExisting} onChange={(e) => setImportExisting(e.target.checked)} />
          <span>
            Also import the rows already in the sheet. Leave this off to take only rows added from now on; turning it on
            assigns every existing row as a new lead at once.
          </span>
        </label>
        <div className="flex items-center gap-3">
          <Button type="submit" className="whitespace-nowrap" disabled={saving}>{saving ? "Connecting…" : "Connect sheet"}</Button>
          {msg && <span role="status" className={cn("text-sm font-medium", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</span>}
        </div>
      </form>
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
