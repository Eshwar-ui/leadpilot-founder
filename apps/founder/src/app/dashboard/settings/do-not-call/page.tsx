"use client";

// Do-not-call list (PRD P0 R24a). A listed number is never put in a calling
// queue and can't be messaged. The lead and its history are kept.

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsBack } from "@/components/layout/SettingsBack";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError, dndApi, type DndEntry } from "@/lib/api";

const SOURCE: Record<string, string> = { request: "They asked", manual: "Added by the team", import: "Imported" };
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function DoNotCallPage() {
  const [entries, setEntries] = useState<DndEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState<DndEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    dndApi
      .list()
      .then((r) => {
        setError(null);
        setEntries(r.entries);
      })
      .catch((e) => setError(errMsg(e, "Couldn't load the list")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await dndApi.remove(removing.id);
      load();
    } catch (e) {
      setError(errMsg(e, "Couldn't remove that number"));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  // Indian numbers are stored as 10 digits, whatever was pasted here.
  const digits = query.replace(/\D/g, "").replace(/^0+/, "").slice(-10);
  const shown = (entries ?? []).filter((e) => !digits || e.phone.includes(digits));

  return (
    <div className="pb-10">
      <SettingsBack />
      <PageHeader title="Do-not-call list" description="These numbers never appear in a calling queue and can't be messaged. Their history is kept." />
      <div className="mt-6 grid gap-6 px-4 sm:px-6 lg:px-8">
        <AddNumber onAdded={load} />
        <Card>
          <CardHeader
            title={entries ? `Blocked numbers (${entries.length})` : "Blocked numbers"}
            action={<input aria-label="Find a number" className="input w-44" inputMode="tel" placeholder="Find a number" value={query} onChange={(e) => setQuery(e.target.value)} />}
          />
          <div className="overflow-x-auto p-5">
            {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
            {!entries ? (
              !error && <Skeleton block className="h-24 w-full" />
            ) : shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">{entries.length ? "No blocked number matches." : "No numbers are blocked."}</p>
            ) : (
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                    <th scope="col" className="py-2 pr-3">Number</th>
                    <th scope="col" className="py-2 pr-3">Reason</th>
                    <th scope="col" className="py-2 pr-3">Added</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3 font-mono text-slate-900">{e.phone}</td>
                      <td className="py-2.5 pr-3">{e.reason || SOURCE[e.source ?? ""] || "—"}</td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {e.created_at ? new Date(e.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                        {e.created_by_name && ` by ${e.created_by_name}`}
                      </td>
                      <td className="py-2.5 text-right"><Button variant="ghost" size="sm" onClick={() => setRemoving(e)}>Allow calls</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
      <Modal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Allow calls to this number?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRemoving(null)}>Keep blocked</Button>
            <Button size="sm" disabled={busy} onClick={remove}>Allow calls</Button>
          </>
        }
      >
        <p>Telecallers will be able to call and message {removing?.phone} again. Only do this if the person agreed to be contacted.</p>
      </Modal>
    </div>
  );
}

function AddNumber({ onAdded }: { onAdded: () => void }) {
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [source, setSource] = useState<"request" | "manual">("request");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const r = await dndApi.add({ phone, reason: reason.trim() || undefined, source });
      setMsg({ ok: true, text: r.created ? "Number blocked" : "That number was already blocked" });
      setPhone("");
      setReason("");
      onAdded();
    } catch (err) {
      setMsg({ ok: false, text: errMsg(err, "Couldn't add that number") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Block a number" />
      <form onSubmit={add} className="grid gap-3 p-5 md:grid-cols-[1fr_1fr_2fr_auto] md:items-end">
        <div>
          <label htmlFor="dnd-phone" className="mb-1 block text-xs font-semibold text-slate-600">Phone number</label>
          <input id="dnd-phone" required inputMode="tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <label htmlFor="dnd-source" className="mb-1 block text-xs font-semibold text-slate-600">Why</label>
          <select id="dnd-source" className="input" value={source} onChange={(e) => setSource(e.target.value as "request" | "manual")}>
            <option value="request">They asked not to be called</option>
            <option value="manual">Our decision</option>
          </select>
        </div>
        <div>
          <label htmlFor="dnd-reason" className="mb-1 block text-xs font-semibold text-slate-600">Note (optional)</label>
          <input id="dnd-reason" className="input" maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <Button type="submit" disabled={saving}>{saving ? "Blocking…" : "Block number"}</Button>
      </form>
      {msg && <p role="status" className={`px-5 pb-4 text-sm font-medium ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </Card>
  );
}
