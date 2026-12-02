"use client";

// Brochures & files (PRD P1 R13). Telecallers share these from the app; each
// share gets its own link, so we know when a prospect opens it. The send
// itself happens inside WhatsApp and is not tracked.

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, filesApi, type OrgFileRow } from "@/lib/api";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<string, string> = {
  brochure: "Brochure",
  price_list: "Price list",
  location: "Location",
  video: "Video",
  other: "Other",
};

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function FilesPage() {
  const [files, setFiles] = useState<OrgFileRow[] | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    filesApi
      .list(showArchived)
      .then((r) => setFiles(r.files))
      .catch((e) => setError(errMsg(e, "Couldn't load files")));
  }, [showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleArchive(f: OrgFileRow) {
    setError(null);
    try {
      await filesApi.update(f.id, { archived: !f.archived });
      load();
    } catch (e) {
      setError(errMsg(e, "Couldn't update that file"));
    }
  }

  return (
    <div className="pb-10">
      <PageHeader
        title="Brochures & Files"
        description="What your team can send to leads on WhatsApp. You see who opened each one."
      />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <AddFile onAdded={load} />
        <Card>
          <CardHeader
            title="Library"
            description="Archiving a file hides it from telecallers and turns off every link already sent for it."
            action={
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input id="show-archived" type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
                Show archived
              </label>
            }
          />
          <div className="overflow-x-auto p-5">
            {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
            {!files ? (
              <Skeleton block className="h-24 w-full" />
            ) : (
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">File</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3 text-right">Shared</th>
                    <th className="py-2 pr-3 text-right">Opened</th>
                    <th className="py-2 pr-3 text-right">Open rate</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {files.length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-slate-500">No files yet. Add your first brochure above.</td></tr>
                  )}
                  {files.map((f) => (
                    <tr key={f.id} className={cn("border-b border-slate-100", f.archived && "text-slate-400")}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{f.label}{f.archived && <span className="ml-2 text-xs font-normal text-slate-500">archived</span>}</div>
                        <div className="max-w-xs truncate text-xs text-slate-500">{f.source === "upload" ? "Uploaded file" : f.url}</div>
                      </td>
                      <td className="py-2.5 pr-3">{KIND_LABEL[f.kind ?? "other"] ?? f.kind}</td>
                      <td className="py-2.5 pr-3 text-right tabular">{f.shares}</td>
                      <td className="py-2.5 pr-3 text-right tabular">{f.opened}</td>
                      <td className="py-2.5 pr-3 text-right tabular">{f.shares ? `${Math.round((f.opened / f.shares) * 100)}%` : "—"}</td>
                      <td className="py-2.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => toggleArchive(f)}>{f.archived ? "Restore" : "Archive"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function AddFile({ onAdded }: { onAdded: () => void }) {
  const [mode, setMode] = useState<"link" | "upload">("link");
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("brochure");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      if (mode === "link") await filesApi.addLink({ label, kind, url });
      else if (file) await filesApi.upload({ label, kind, file });
      else throw new ApiError(422, "Choose a file to upload");
      setLabel("");
      setUrl("");
      setFile(null);
      setMsg({ ok: true, text: "Added to the library" });
      onAdded();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't add that file") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Add a file"
        action={
          <div className="flex rounded-lg border border-slate-200 p-0.5" role="tablist" aria-label="How to add">
            {(["link", "upload"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)}
                className={cn("rounded-md px-3 py-1 text-xs font-semibold", mode === m ? "bg-slate-900 text-white" : "text-slate-600")}>
                {m === "link" ? "Link" : "Upload"}
              </button>
            ))}
          </div>
        }
      />
      <form onSubmit={add} className="grid gap-3 p-5 md:grid-cols-[2fr_minmax(9rem,1fr)_3fr_auto] md:items-end">
        <div>
          <label htmlFor="file-label" className="mb-1 block text-xs font-semibold text-slate-600">Name</label>
          <input id="file-label" required className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Hair PRP brochure" />
        </div>
        <div>
          <label htmlFor="file-kind" className="mb-1 block text-xs font-semibold text-slate-600">Type</label>
          <select id="file-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {mode === "link" ? (
          <div>
            <label htmlFor="file-url" className="mb-1 block text-xs font-semibold text-slate-600">Link (https)</label>
            <input id="file-url" type="url" required className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" />
          </div>
        ) : (
          <div>
            <label htmlFor="file-upload" className="mb-1 block text-xs font-semibold text-slate-600">PDF or image, up to 15 MB</label>
            <input id="file-upload" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="input py-1.5"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
        )}
        <Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add file"}</Button>
      </form>
      {msg && <p role="status" className={cn("px-5 pb-4 text-sm font-medium", msg.ok ? "text-emerald-700" : "text-red-700")}>{msg.text}</p>}
    </Card>
  );
}
