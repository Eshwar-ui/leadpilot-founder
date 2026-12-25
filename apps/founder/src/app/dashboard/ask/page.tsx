"use client";

// Ask LeadPilot (PRD P2 R21). The server matches the question to one of a
// fixed set of reports, so an answer is always a real count, and a question it
// doesn't recognise says so.

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ApiError, askApi, type AskAnswer } from "@/lib/api";

export default function AskPage() {
  const [question, setQuestion] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    askApi.suggestions().then((r) => setSuggestions(r.suggestions)).catch(() => undefined);
  }, []);

  async function ask(q: string) {
    if (q.trim().length < 2 || busy) return;
    setQuestion(q);
    setBusy(true);
    setError(null);
    try {
      setAnswer(await askApi.ask(q.trim()));
    } catch (e) {
      setAnswer(null);
      setError(e instanceof ApiError ? e.message : "Couldn't get an answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-10">
      <PageHeader title="Ask LeadPilot" description="Ask about calls, leads, revenue, callbacks and visits." />
      <div className="mt-6 grid max-w-4xl gap-6 px-4 sm:px-6 lg:px-8">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
        >
          <input
            aria-label="Your question"
            className="input"
            maxLength={300}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="How much revenue did we close this month?"
          />
          <Button type="submit" disabled={busy || question.trim().length < 2}>{busy ? "Checking…" : "Ask"}</Button>
        </form>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <div aria-live="polite">
          {answer && (
            <Card className="overflow-hidden">
              <div className="p-5">
                <p className="text-xs text-slate-500">{answer.question}</p>
                <p className="mt-1 text-base font-semibold text-slate-900">{answer.answer}</p>
              </div>
              {answer.rows.length > 0 && (
                <div className="overflow-x-auto border-t border-slate-100">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                        {answer.columns.map((c) => <th key={c} scope="col" className="px-5 py-2.5">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {answer.rows.map((row, i) => (
                        <tr key={i}>
                          {row.map((cell, j) => <td key={j} className="px-5 py-2.5 text-slate-700">{cell}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(answer.link || answer.total_rows > answer.rows.length) && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                  <span>{answer.total_rows > answer.rows.length && `Showing ${answer.rows.length} of ${answer.total_rows}`}</span>
                  {answer.link && <Link href={answer.link} className="font-semibold text-primary-700 hover:underline">Open the full page</Link>}
                </div>
              )}
            </Card>
          )}
        </div>

        {suggestions.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Questions you can ask</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => ask(s)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm text-slate-700 hover:border-primary-200 hover:bg-primary-50/30 disabled:opacity-50"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
