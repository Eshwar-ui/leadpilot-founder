"use client";

// WhatsApp template library (PRD P0 R8). A telecaller picks one, WhatsApp
// opens with the text ready, and they press send themselves. We record that it
// was shared; we can't know that it was sent or read, so never say so here.

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsBack } from "@/components/layout/SettingsBack";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, whatsappTemplatesApi, type WhatsappTemplate } from "@/lib/api";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { cn } from "@/lib/utils";

// Must match RESOLVERS in the backend's app/services/whatsapp_share.py.
const FIELDS: { key: string; label: string; sample: string }[] = [
  { key: "first_name", label: "First name", sample: "Asha" },
  { key: "lead_name", label: "Full name", sample: "Asha Rao" },
  { key: "telecaller_name", label: "Telecaller", sample: "Priya" },
  { key: "org_name", label: "Your business", sample: "your business" },
  { key: "lead_phone", label: "Lead's phone", sample: "98765 43210" },
];

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function preview(body: string, link: string) {
  const text = body.replace(/\{\{\s*([A-Za-z_]\w*)\s*\}\}/g, (_, k: string) => FIELDS.find((f) => f.key === k.toLowerCase())?.sample ?? "");
  return link.trim() ? `${text}\n${link.trim()}` : text;
}

export default function WhatsappTemplatesPage() {
  const [templates, setTemplates] = useState<WhatsappTemplate[] | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<WhatsappTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);

  const load = useCallback(() => {
    return whatsappTemplatesApi
      .list(showArchived)
      .then((r) => {
        setError(null);
        setTemplates(r.templates);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load templates")));
  }, [showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (e) {
      setError(errMsg(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  function edit(t: WhatsappTemplate) {
    if (t.id === editing?.id) return;
    if (dirty && !window.confirm("You have an unsaved message. Open this template and lose it?")) return;
    setEditing(t);
    window.scrollTo({ top: 0 });
  }

  const active = (templates ?? []).filter((t) => !t.archived);

  function move(t: WhatsappTemplate, by: -1 | 1) {
    const ids = active.map((x) => x.id);
    const i = ids.indexOf(t.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    void run(() => whatsappTemplatesApi.reorder(ids), "Couldn't change the order");
  }

  return (
    <div className="pb-10">
      <SettingsBack />
      <PageHeader title="WhatsApp templates" description="Messages your telecallers can open in WhatsApp, ready to send." />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <Editor
          key={editing?.id ?? "new"}
          template={editing}
          onDone={() => {
            setEditing(null);
            load();
          }}
          onCancel={() => setEditing(null)}
          onDirty={setDirty}
        />
        <Card>
          <CardHeader
            title="Library"
            description="Telecallers see them in this order."
            action={
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
                Show archived
              </label>
            }
          />
          {error && <p role="alert" className="px-5 pt-4 text-sm text-red-700">{error}</p>}
          {!templates ? (
            !error && <div className="p-5"><Skeleton block className="h-24 w-full" /></div>
          ) : templates.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No templates yet. Write your first one above.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {templates.map((t) => {
                const i = active.findIndex((x) => x.id === t.id);
                return (
                  <li key={t.id} className={cn("flex flex-wrap items-start gap-4 p-5", t.archived && "opacity-60")}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {t.name} {t.archived && <Badge>Archived</Badge>}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{t.body}</p>
                      {t.attachment_url && <p className="mt-1 truncate text-xs text-slate-500">{t.attachment_url}</p>}
                      {t.unknown_placeholders.length > 0 && (
                        <p className="mt-1 text-xs font-medium text-amber-700">Not recognised, will be left out: {t.unknown_placeholders.join(", ")}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {!t.archived && (
                        <>
                          <Button variant="ghost" size="sm" aria-label={`Move ${t.name} up`} disabled={busy || i <= 0} onClick={() => move(t, -1)}><ArrowUp className="size-4" /></Button>
                          <Button variant="ghost" size="sm" aria-label={`Move ${t.name} down`} disabled={busy || i === active.length - 1} onClick={() => move(t, 1)}><ArrowDown className="size-4" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => edit(t)}>Edit</Button>
                        </>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => run(() => whatsappTemplatesApi.update(t.id, { archived: !t.archived }), "Couldn't update that template")}>
                        {t.archived ? "Restore" : "Archive"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Editor({ template, onDone, onCancel, onDirty }: { template: WhatsappTemplate | null; onDone: () => void; onCancel: () => void; onDirty: (dirty: boolean) => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [link, setLink] = useState(template?.attachment_url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const changed = name !== (template?.name ?? "") || body !== (template?.body ?? "") || link !== (template?.attachment_url ?? "");

  useEffect(() => {
    onDirty(changed);
  }, [changed, onDirty]);

  function insert(key: string) {
    const el = bodyRef.current;
    const at = el?.selectionStart ?? body.length;
    const token = `{{${key}}}`;
    setBody(body.slice(0, at) + token + body.slice(el?.selectionEnd ?? at));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const input = { name: name.trim(), body: body.trim(), attachment_url: link.trim() };
    try {
      if (template) await whatsappTemplatesApi.update(template.id, input);
      else await whatsappTemplatesApi.create(input);
      setName("");
      setBody("");
      setLink("");
      onDone();
    } catch (err) {
      setError(errMsg(err, "Couldn't save the template"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title={template ? `Edit "${template.name}"` : "New template"} />
      <form onSubmit={save} className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <div>
            <label htmlFor="wa-name" className="mb-1 block text-xs font-semibold text-slate-600">Name</label>
            <input id="wa-name" required maxLength={160} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="After first call" />
          </div>
          <div>
            <label htmlFor="wa-body" className="mb-1 block text-xs font-semibold text-slate-600">Message</label>
            <textarea id="wa-body" ref={bodyRef} required maxLength={4000} rows={6} className="input h-auto py-2" value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">Insert</span>
              {FIELDS.map((f) => (
                <button key={f.key} type="button" onClick={() => insert(f.key)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="wa-link" className="mb-1 block text-xs font-semibold text-slate-600">Link to add at the end (optional)</label>
            <input id="wa-link" type="url" maxLength={2000} className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving || !name.trim() || !body.trim()}>{saving ? "Saving…" : template ? "Save changes" : "Add template"}</Button>
            {template && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-slate-600">Preview</p>
          <div className="min-h-28 whitespace-pre-line break-words rounded-lg bg-emerald-50 p-4 text-sm text-slate-800">
            {preview(body, link) || <span className="text-slate-500">Your message appears here.</span>}
          </div>
        </div>
      </form>
    </Card>
  );
}
