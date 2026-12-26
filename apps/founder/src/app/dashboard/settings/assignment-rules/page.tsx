"use client";

// Assignment rules (PRD P0 R3). Checked top to bottom when a lead arrives; the
// first match decides who gets it. Only the lead's source is offered as a
// condition: it is the one field every new lead has on arrival. Rules made
// through the API with other conditions are shown and kept as they are.

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsBack } from "@/components/layout/SettingsBack";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  ApiError, adSpendApi, isAssignment, rulesApi, teamApi,
  type AssignAction, type AssignmentRule, type Rule, type RuleGuards, type RuleMatch, type TeamMember,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function describeWho(action: AssignAction, name: (id: string) => string) {
  if (action.mode === "specific") return name(action.user_id);
  if (action.mode === "percentage") return action.split.map((s) => `${name(s.user_id)} ${s.percent}%`).join(", ");
  return action.user_ids?.length ? `Shared evenly: ${action.user_ids.map(name).join(", ")}` : "Shared evenly across the team";
}

/** Everyone a rule names. Empty means the whole team. */
function targets(action: AssignAction): string[] {
  if (action.mode === "specific") return [action.user_id];
  if (action.mode === "percentage") return action.split.map((s) => s.user_id);
  return action.user_ids ?? [];
}

function describeMatch(m: RuleMatch | null) {
  if (!m) return "Every new lead";
  const parts: string[] = [];
  if (m.source) parts.push(`source is ${list(m.source).join(" or ")}`);
  if (m.language) parts.push(`language is ${list(m.language).join(" or ")}`);
  if (m.service) parts.push(`service is ${list(m.service).join(" or ")}`);
  if (m.value_min !== undefined) parts.push(`value from ₹${m.value_min.toLocaleString("en-IN")}`);
  if (m.value_max !== undefined) parts.push(`value up to ₹${m.value_max.toLocaleString("en-IN")}`);
  return parts.length ? `When ${parts.join(" and ")}` : "Every new lead";
}

function describeGuards(g: RuleGuards | null) {
  const parts: string[] = [];
  if (g?.require_checked_in) parts.push("only people who are checked in");
  if (g?.working_hours) {
    const d = g.working_hours.days;
    parts.push(`${g.working_hours.start} to ${g.working_hours.end}${d ? `, ${d.map((x) => DAYS[x]).join(" ")}` : ""}`);
  }
  return parts.join(" · ");
}

export default function AssignmentRulesPage() {
  const [all, setAll] = useState<Rule[] | null>(null);
  const rules = all?.filter(isAssignment) ?? null;
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [editing, setEditing] = useState<AssignmentRule | "new" | null>(null);
  const [deleting, setDeleting] = useState<AssignmentRule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);

  const load = useCallback(() => {
    return rulesApi
      .list()
      .then((r) => {
        setError(null);
        setAll(r.rules);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load rules")));
  }, []);

  useEffect(() => {
    load();
    teamApi.list().then((m) => setTeam(m.filter((x) => x.role === "telecaller"))).catch((e) => setTeamError(errMsg(e, "Couldn't load your telecallers")));
  }, [load]);

  const name = (id: string) => {
    if (!team) return "…";
    const member = team.find((t) => t.id === id);
    if (!member) return "Former telecaller";
    return member.status === "Active" ? member.name : `${member.name} (inactive)`;
  };
  const nobodyActive = (action: AssignAction) => {
    const ids = targets(action);
    return team !== null && ids.length > 0 && !team.some((t) => t.status === "Active" && ids.includes(t.id));
  };

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await action();
      // Awaited, so a second click on an arrow works from the new order.
      await load();
    } catch (e) {
      setError(errMsg(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  function move(i: number, by: -1 | 1) {
    if (!all || !rules) return;
    // Automations share the list, and the server wants every id.
    const ids = all.map((r) => r.id);
    const [a, b] = [ids.indexOf(rules[i].id), ids.indexOf(rules[i + by].id)];
    [ids[a], ids[b]] = [ids[b], ids[a]];
    void run(() => rulesApi.reorder(ids), "Couldn't change the order");
  }

  const catchAll = rules?.findIndex((r) => r.enabled && r.trigger === "lead_created" && !r.match) ?? -1;

  return (
    <div className="pb-10">
      <SettingsBack />
      <PageHeader
        title="Assignment rules"
        description="Decide who gets each new lead. The first matching rule wins. If none match, leads are shared evenly."
        action={editing === null && <Button size="sm" disabled={!team} onClick={() => setEditing("new")}>Add rule</Button>}
      />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        {editing !== null && team && (
          <Editor
            key={editing === "new" ? "new" : editing.id}
            rule={editing === "new" ? null : editing}
            team={team}
            onDone={() => {
              setEditing(null);
              load();
            }}
            onCancel={() => setEditing(null)}
          />
        )}
        <Card>
          <CardHeader title="Rules" description="Checked from top to bottom. A telecaller always keeps a lead they add themselves." />
          {(error ?? teamError) && <p role="alert" className="px-5 pt-4 text-sm text-red-700">{error ?? teamError}</p>}
          {!rules ? (
            !error && <div className="p-5"><Skeleton block className="h-24 w-full" /></div>
          ) : rules.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No rules yet. New leads are shared evenly across your active telecallers.</p>
          ) : (
            <ol className="divide-y divide-slate-100">
              {rules.map((r, i) => {
                const guards = describeGuards(r.guards);
                return (
                  <li key={r.id} className={cn("flex flex-wrap items-start gap-4 p-5", !r.enabled && "bg-slate-50")}>
                    <span className="mt-0.5 w-5 text-sm font-semibold text-slate-500">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{r.name} {!r.enabled && <Badge>Off</Badge>}</p>
                      <p className="mt-1 text-sm text-slate-600">{describeMatch(r.match)}</p>
                      <p className="text-sm text-slate-600">Goes to: {describeWho(r.action, name)}</p>
                      {guards && <p className="mt-1 text-xs text-slate-500">{guards}</p>}
                      {r.enabled && nobodyActive(r.action) && (
                        <p className="mt-1 text-xs font-medium text-amber-700">Nobody in this rule is active, so its leads wait unassigned. Edit it to choose someone else.</p>
                      )}
                      {r.enabled && catchAll !== -1 && i > catchAll && (
                        <p className="mt-1 text-xs font-medium text-amber-700">Never reached: rule {catchAll + 1} above already takes every lead.</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button variant="ghost" size="sm" aria-label={`Move ${r.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                      <Button variant="ghost" size="sm" aria-label={`Move ${r.name} down`} disabled={busy || i === rules.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => rulesApi.update(r.id, { enabled: !r.enabled }), "Couldn't update that rule")}>{r.enabled ? "Turn off" : "Turn on"}</Button>
                      <Button variant="ghost" size="sm" disabled={!team || editing !== null} onClick={() => { setEditing(r); window.scrollTo({ top: 0 }); }}>Edit</Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleting(r)}>Delete</Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </div>
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this rule?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>Keep rule</Button>
            <Button variant="danger" size="sm" disabled={busy} onClick={() => deleting && run(() => rulesApi.remove(deleting.id), "Couldn't delete that rule").then(() => setDeleting(null))}>Delete rule</Button>
          </>
        }
      >
        <p>&ldquo;{deleting?.name}&rdquo; will stop applying to new leads. Leads already assigned stay where they are.</p>
      </Modal>
    </div>
  );
}

type Mode = AssignAction["mode"];

function Editor({ rule, team, onDone, onCancel }: { rule: AssignmentRule | null; team: TeamMember[]; onDone: () => void; onCancel: () => void }) {
  const a = rule?.action;
  const isTelecaller = (id: string) => team.some((t) => t.id === id);
  const removed = a ? targets(a).filter((id) => !isTelecaller(id)).length : 0;
  const [name, setName] = useState(rule?.name ?? "");
  const [sources, setSources] = useState(list(rule?.match?.source).join(", "));
  const [known, setKnown] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>(a?.mode ?? "round_robin");
  const [one, setOne] = useState(a?.mode === "specific" && isTelecaller(a.user_id) ? a.user_id : "");
  const [some, setSome] = useState<string[]>(a?.mode === "round_robin" ? (a.user_ids ?? []).filter(isTelecaller) : []);
  const [split, setSplit] = useState<Record<string, string>>(
    a?.mode === "percentage" ? Object.fromEntries(a.split.filter((s) => isTelecaller(s.user_id)).map((s) => [s.user_id, String(s.percent)])) : {}
  );
  const [checkedIn, setCheckedIn] = useState(rule?.guards?.require_checked_in ?? false);
  const wh = rule?.guards?.working_hours;
  const [useHours, setUseHours] = useState(Boolean(wh));
  const [start, setStart] = useState(wh?.start ?? "09:00");
  const [end, setEnd] = useState(wh?.end ?? "19:00");
  const [days, setDays] = useState<number[]>(wh?.days ?? [0, 1, 2, 3, 4, 5]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adSpendApi.list().then((r) => setKnown(r.known_sources)).catch(() => undefined);
  }, []);

  // Inactive people get no leads, so offer them only where already chosen.
  const chosen = (id: string) => one === id || some.includes(id) || Number(split[id]) > 0;
  const people = team.filter((t) => t.status === "Active" || chosen(t.id));
  const label = (t: TeamMember) => (t.status === "Active" ? t.name : `${t.name} (inactive)`);

  const total = Object.values(split).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const problem =
    !name.trim() ? "Give the rule a name."
    : mode === "specific" && !one ? "Choose who gets the lead."
    : mode === "percentage" && Math.abs(total - 100) > 0.01 ? `The shares add up to ${total}%. They need to make 100%.`
    : useHours && days.length === 0 ? "Choose at least one day."
    : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    const source = sources.split(",").map((s) => s.trim()).filter(Boolean);
    const { source: _old, ...otherConditions } = rule?.match ?? {};
    void _old;
    const match: RuleMatch = { ...otherConditions, ...(source.length ? { source } : {}) };
    const action: AssignAction =
      mode === "specific" ? { type: "assign", mode, user_id: one }
      : mode === "percentage" ? { type: "assign", mode, split: Object.entries(split).filter(([, v]) => Number(v) > 0).map(([user_id, v]) => ({ user_id, percent: Number(v) })) }
      : { type: "assign", mode, user_ids: some };
    const guards: RuleGuards = {
      ...(rule?.guards?.timezone ? { timezone: rule.guards.timezone } : {}),
      ...(checkedIn ? { require_checked_in: true } : {}),
      ...(useHours ? { working_hours: { start, end, days } } : {}),
    };
    const input = { name: name.trim(), trigger: "lead_created", match, action, guards, enabled: rule?.enabled ?? true };
    setSaving(true);
    setError(null);
    try {
      if (rule) await rulesApi.update(rule.id, input);
      else await rulesApi.create(input);
      onDone();
    } catch (err) {
      setError(errMsg(err, "Couldn't save the rule"));
      setSaving(false);
    }
  }

  const toggle = <T,>(items: T[], item: T) => (items.includes(item) ? items.filter((x) => x !== item) : [...items, item]);

  return (
    <Card>
      <CardHeader title={rule ? "Edit rule" : "New rule"} description={rule ? undefined : "It is added at the bottom of the list. Move it up to give it priority."} />
      <form onSubmit={save} className="grid gap-5 p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="rule-name" className="mb-1 block text-xs font-semibold text-slate-600">Name</label>
            <input id="rule-name" maxLength={160} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Meta leads to Priya" />
          </div>
          <div>
            <label htmlFor="rule-source" className="mb-1 block text-xs font-semibold text-slate-600">Lead source</label>
            <input id="rule-source" list="rule-sources" className="input" value={sources} onChange={(e) => setSources(e.target.value)} placeholder="Any source" />
            <datalist id="rule-sources">{known.map((s) => <option key={s} value={s} />)}</datalist>
            <p className="mt-1 text-xs text-slate-500">Use the name shown on the lead. Separate several with commas. Leave blank for every lead.</p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-1 text-xs font-semibold text-slate-600">Who gets the lead</legend>
          <div className="flex flex-wrap gap-4 text-sm text-slate-700">
            {([["round_robin", "Share evenly"], ["specific", "One person"], ["percentage", "Split by share"]] as [Mode, string][]).map(([m, label]) => (
              <label key={m} className="flex items-center gap-2">
                <input type="radio" name="rule-mode" checked={mode === m} onChange={() => setMode(m)} /> {label}
              </label>
            ))}
          </div>
          <div className="mt-3">
            {removed > 0 && (
              <p className="mb-2 text-xs font-medium text-amber-700">
                {removed === 1 ? "Someone" : `${removed} people`} in this rule no longer {removed === 1 ? "works" : "work"} as a telecaller and will be taken out when you save. Check who gets the lead.
              </p>
            )}
            {people.length === 0 ? (
              <p className="text-sm text-slate-500">You have no active telecallers yet.</p>
            ) : mode === "specific" ? (
              <select aria-label="Telecaller" className="input max-w-xs" value={one} onChange={(e) => setOne(e.target.value)}>
                <option value="">Choose a telecaller</option>
                {people.map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}
              </select>
            ) : mode === "round_robin" ? (
              <>
                <div className="flex flex-wrap gap-3">
                  {people.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={some.includes(t.id)} onChange={() => setSome(toggle(some, t.id))} /> {label(t)}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-500">Choose nobody to include the whole team.</p>
              </>
            ) : (
              <div className="grid max-w-sm gap-2">
                {people.map((t) => (
                  <label key={t.id} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                    {label(t)}
                    <span className="flex items-center gap-1">
                      <input type="number" min={0} max={100} className="input w-20" value={split[t.id] ?? ""} onChange={(e) => setSplit({ ...split, [t.id]: e.target.value })} /> %
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </fieldset>

        <fieldset className="grid gap-3 text-sm text-slate-700">
          <legend className="mb-1 text-xs font-semibold text-slate-600">Limits (optional)</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checkedIn} onChange={(e) => setCheckedIn(e.target.checked)} /> Only give leads to people who are checked in
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={useHours} onChange={(e) => setUseHours(e.target.checked)} /> Only during working hours (India time)
          </label>
          {useHours && (
            <div className="flex flex-wrap items-center gap-3 pl-6">
              <input type="time" aria-label="From" className="input w-32" value={start} onChange={(e) => setStart(e.target.value)} />
              <span>to</span>
              <input type="time" aria-label="Until" className="input w-32" value={end} onChange={(e) => setEnd(e.target.value)} />
              {DAYS.map((d, i) => (
                <label key={d} className="flex items-center gap-1"><input type="checkbox" checked={days.includes(i)} onChange={() => setDays(toggle(days, i).sort())} /> {d}</label>
              ))}
            </div>
          )}
          {(checkedIn || useHours) && <p className="text-xs text-slate-500">Leads that arrive when nobody qualifies wait unassigned, and are handed out within five minutes of someone becoming available.</p>}
        </fieldset>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={saving || problem !== null}>{saving ? "Saving…" : rule ? "Save changes" : "Add rule"}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          {problem && <span className="text-xs text-slate-500">{problem}</span>}
        </div>
      </form>
    </Card>
  );
}
