"use client";

// Automations (PRD R18): ready-made rules the founder switches on. They run
// beside assignment rules in the same table, but every match runs, not just
// the first. A message is only ever prepared, so nothing here may say "sent".

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsBack } from "@/components/layout/SettingsBack";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiError, isAssignment, rulesApi, whatsappTemplatesApi,
  type AutomationAction, type AutomationPreset, type AutomationRun, type Rule, type RuleMatch, type WhatsappTemplate,
} from "@/lib/api";

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

const OUTCOME: Record<string, string> = {
  no_answer: "no answer", busy: "busy", switched_off: "switched off",
  wrong_number: "wrong number", call_back: "call back later", connected: "we spoke",
};

function describeWhen(trigger: string, m: RuleMatch | null) {
  const stage = list(m?.stage).join(" or ");
  const verdict = list(m?.verdict).join(" or ");
  const outcome = list(m?.disposition).map((d) => OUTCOME[d] ?? d).join(" or ");
  const when: Record<string, string> = {
    lead_created: "When a new lead arrives",
    verdict_set: `When a call shows a lead is ${verdict || "scored"}`,
    stage_changed: stage ? `When a lead moves to ${stage}` : "When a lead changes stage",
    disposition_logged: outcome ? `When a call ends with: ${outcome}` : "After every call outcome",
    re_enquiry: "When a lead enquires again",
    sla_breached: "When a new lead isn't called in time",
  };
  const extra: string[] = [];
  if (m?.source) extra.push(`from ${list(m.source).join(" or ")}`);
  if (m?.language) extra.push(`speaking ${list(m.language).join(" or ")}`);
  if (m?.service) extra.push(`asking about ${list(m.service).join(" or ")}`);
  if (m?.value_min !== undefined) extra.push(`worth ₹${m.value_min.toLocaleString("en-IN")} or more`);
  if (m?.value_max !== undefined) extra.push(`worth up to ₹${m.value_max.toLocaleString("en-IN")}`);
  return [when[trigger] ?? trigger, ...extra].join(", ");
}

function describeDo(action: Rule["action"] | AutomationPreset["action"], templates: WhatsappTemplate[]) {
  switch (action.type) {
    case "notify":
      return action.to === "owner" ? "Notify the lead's telecaller" : action.to === "both" ? "Notify you and the lead's telecaller" : "Notify you";
    case "prepare_whatsapp": {
      if (!("template_id" in action)) return "Prepare a WhatsApp message for the telecaller to check and share";
      const t = templates.find((x) => x.id === action.template_id);
      return t && !t.archived ? `Prepare “${t.name}” for the telecaller to check and share` : "The WhatsApp message it used was removed. Choose another.";
    }
    case "schedule_follow_up":
      return "in_hours" in action ? `Schedule a follow-up ${hours(action.in_hours)} later` : "Schedule a follow-up";
    case "assign":
      return "Give the lead to another telecaller";
    default:
      return "This action isn't available yet";
  }
}

const hours = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`);

function fmt(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

type Editing = { preset: AutomationPreset; rule: Rule | null };

export default function AutomationsPage() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [presets, setPresets] = useState<AutomationPreset[]>([]);
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [history, setHistory] = useState<{ counts: Record<string, number>; runs: AutomationRun[] } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([rulesApi.list(), rulesApi.presets(), rulesApi.runs(), whatsappTemplatesApi.list()])
      .then(([r, p, h, t]) => {
        setError(null);
        setRules(r.rules.filter((x) => !isAssignment(x)));
        setPresets(p.presets);
        setHistory(h);
        setTemplates(t.templates);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load automations")));
  }, []);

  useEffect(load, [load]);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await action();
      load();
      return true;
    } catch (e) {
      setError(errMsg(e, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const presetOf = (r: Rule) => presets.find((p) => "preset" in r.action && r.action.preset === p.key);
  const unused = presets.filter((p) => !rules?.some((r) => presetOf(r)?.key === p.key));
  const asksNothing = (p: AutomationPreset) => Object.keys(p.needs).length === 0;

  function turnOn(p: AutomationPreset) {
    if (!asksNothing(p)) return setEditing({ preset: p, rule: null });
    void run(
      () => rulesApi.create({ name: p.title, trigger: p.trigger, match: p.match, action: p.action as AutomationAction, guards: null, enabled: true }),
      "Couldn't turn that on"
    );
  }

  return (
    <div className="pb-10">
      <SettingsBack />
      <PageHeader title="Automations" description="Things LeadPilot does for you when something happens. Messages are prepared for your telecaller to check and share, never sent on their own." />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error} <button className="font-semibold underline" onClick={load}>Retry</button>
          </p>
        )}
        <Card>
          <CardHeader title="Your automations" description="Every one that matches runs. Leads who asked not to be called get no messages or follow-ups." />
          {!rules ? (
            !error && <div className="p-5"><Skeleton block className="h-24 w-full" /></div>
          ) : rules.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">None yet. Turn one on below.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rules.map((r) => {
                const preset = presetOf(r);
                const count = history?.counts[r.id] ?? 0;
                return (
                  <li key={r.id} className={`flex flex-wrap items-start gap-4 p-5 ${r.enabled ? "" : "bg-slate-50"}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{r.name} {!r.enabled && <Badge>Off</Badge>}</p>
                      <p className="mt-1 text-sm text-slate-600">{describeWhen(r.trigger, r.match)}</p>
                      <p className="text-sm text-slate-600">{r.runs ? describeDo(r.action, templates) : "This action isn't available yet, so it does nothing."}</p>
                      <p className="mt-1 text-xs text-slate-500">Worked {count} time{count === 1 ? "" : "s"} in the last 30 days</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button variant="ghost" size="sm" disabled={busy} aria-label={`${r.enabled ? "Turn off" : "Turn on"} ${r.name}`} onClick={() => run(() => rulesApi.update(r.id, { enabled: !r.enabled }), "Couldn't change that automation")}>{r.enabled ? "Turn off" : "Turn on"}</Button>
                      {preset && !asksNothing(preset) && <Button variant="ghost" size="sm" aria-label={`Edit ${r.name}`} onClick={() => setEditing({ preset, rule: r })}>Edit</Button>}
                      <Button variant="ghost" size="sm" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>Delete</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {rules && unused.length > 0 && (
          <Card>
            <CardHeader title="Ready to turn on" />
            <ul className="divide-y divide-slate-100">
              {unused.map((p) => (
                <li key={p.key} className="flex flex-wrap items-center gap-4 p-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                    <p className="mt-1 text-sm text-slate-600">{describeWhen(p.trigger, p.match)}. {describeDo(p.action, templates)}.</p>
                  </div>
                  <Button variant="outline" size="sm" disabled={busy} aria-label={`${asksNothing(p) ? "Turn on" : "Set up"}: ${p.title}`} onClick={() => turnOn(p)}>{asksNothing(p) ? "Turn on" : "Set up"}</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {history && (
          <Card>
            <CardHeader title="What they did" description="The latest runs from the last 30 days, including ones that were skipped and why." />
            {history.runs.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing yet. Runs appear here as leads and calls come in.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {history.runs.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <span className="min-w-0 text-slate-700">
                      <Link href={`/dashboard/leads/detail?id=${h.lead_id}`} className="font-medium text-slate-900 hover:underline">{h.lead_name}</Link>
                      {" · "}{h.rule_name}
                      <span className="block text-xs text-slate-500">{h.why} · {!h.done && <Badge>Skipped</Badge>} {h.result}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-slate-500">{fmt(h.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {editing && (
        <SetUp
          key={editing.rule?.id ?? editing.preset.key}
          editing={editing}
          templates={templates.filter((t) => !t.archived)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this automation?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>Keep it</Button>
            <Button variant="danger" size="sm" disabled={busy} onClick={() => deleting && run(() => rulesApi.remove(deleting.id), "Couldn't delete that automation").then(() => setDeleting(null))}>Delete</Button>
          </>
        }
      >
        <p>&ldquo;{deleting?.name}&rdquo; will stop. What it already did stays on each lead.</p>
      </Modal>
    </div>
  );
}

function SetUp({ editing, templates, onClose, onSaved }: { editing: Editing; templates: WhatsappTemplate[]; onClose: () => void; onSaved: () => void }) {
  const { preset, rule } = editing;
  const saved = rule?.action;
  const [template, setTemplate] = useState(saved?.type === "prepare_whatsapp" && templates.some((t) => t.id === saved.template_id) ? saved.template_id : "");
  const [inHours, setInHours] = useState(String(saved?.type === "schedule_follow_up" ? saved.in_hours : preset.needs.in_hours ?? ""));
  const [value, setValue] = useState(String(rule?.match?.value_min ?? preset.needs.value_min ?? ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const asks = (k: keyof AutomationPreset["needs"]) => k in preset.needs;
  const whole = (v: string, max: number) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max;
  const problem =
    asks("template_id") && !template ? "Choose a message."
    : asks("in_hours") && !whole(inHours, 720) ? "Enter between 1 and 720 hours."
    : asks("value_min") && !whole(value, 1e12) ? "Enter an amount in rupees."
    : null;

  async function save() {
    if (problem) return;
    setSaving(true);
    setError(null);
    const action = {
      ...preset.action,
      ...(asks("template_id") ? { template_id: template } : {}),
      ...(asks("in_hours") ? { in_hours: Number(inHours) } : {}),
    } as AutomationAction;
    const match = { ...(rule?.match ?? preset.match), ...(asks("value_min") ? { value_min: Number(value) } : {}) };
    try {
      if (rule) await rulesApi.update(rule.id, { action, match });
      else await rulesApi.create({ name: preset.title, trigger: preset.trigger, match, action, guards: null, enabled: true });
      onSaved();
    } catch (e) {
      setError(errMsg(e, "Couldn't save"));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={preset.title}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={saving || problem !== null} onClick={save}>{saving ? "Saving…" : rule ? "Save changes" : "Turn on"}</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p>{describeWhen(preset.trigger, preset.match)}.</p>
        {asks("template_id") && (templates.length === 0 ? (
          <p>You have no WhatsApp messages yet. <Link href="/dashboard/settings/whatsapp-templates" className="font-semibold text-primary-700 underline">Write one first</Link>.</p>
        ) : (
          <div>
            <label htmlFor="auto-template" className="mb-1 block text-xs font-semibold text-slate-600">Message to prepare</label>
            <select id="auto-template" className="input" value={template} onChange={(e) => setTemplate(e.target.value)}>
              <option value="">Choose a message</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">Your telecaller sees it on the lead, checks it and presses send in WhatsApp.</p>
          </div>
        ))}
        {asks("in_hours") && (
          <div>
            <label htmlFor="auto-hours" className="mb-1 block text-xs font-semibold text-slate-600">Hours until the follow-up</label>
            <input id="auto-hours" type="number" min={1} max={720} className="input w-32" value={inHours} onChange={(e) => setInHours(e.target.value)} />
            <p className="mt-1 text-xs text-slate-500">Skipped if the lead already has one planned.</p>
          </div>
        )}
        {asks("value_min") && (
          <div>
            <label htmlFor="auto-value" className="mb-1 block text-xs font-semibold text-slate-600">Deal value from (₹)</label>
            <input id="auto-value" type="number" min={1} className="input w-40" value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
        )}
        {problem && !(asks("template_id") && templates.length === 0) && <p className="text-xs text-slate-500">{problem}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
