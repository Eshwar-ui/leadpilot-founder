"use client";

import { Megaphone, PlugZap } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";

// Deliberately still a placeholder, and deliberately linked in the sidebar:
// the founder should be able to see that ad reporting is coming rather than
// discover the page only once it has data.
//
// The copy carries one job beyond "coming soon": the word "campaign" means two
// different things in this product. Everywhere else it refers to CALLING
// campaigns — lists of leads a telecaller works through. This page is the
// other one: money spent buying leads on Meta and Google. Nothing on this
// screen should leave that ambiguous, and nothing here invents a number.
const PLANNED = [
  {
    title: "Spend by campaign",
    body: "Daily and month-to-date ad spend for each Meta and Google campaign, pulled from the ad accounts you connect.",
  },
  {
    title: "Cost per lead",
    body: "Spend divided by the leads that campaign actually delivered, so an expensive campaign that sends good leads stops looking like a bad one.",
  },
  {
    title: "Return on ad spend",
    body: "Closed-won revenue traced back to the campaign that sourced the lead, against what that campaign cost.",
  },
  {
    title: "Budget guardrails",
    body: "An alert when a campaign's cost per lead drifts past the threshold you set, instead of finding out at the end of the month.",
  },
];

export default function AdCampaignsPage() {
  return (
    <div className="pb-10">
      <PageHeader
        title="Ad Campaigns"
        description="Paid advertising spend on Meta and Google — what you pay to buy leads, and what those leads are worth"
      />

      <div className="mt-4 space-y-4 px-4 sm:px-6 lg:px-8">
        <Card className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary-50 text-primary-600">
            <Megaphone className="size-6" />
          </span>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">Not connected yet</h2>
            <p className="mx-auto max-w-lg text-sm text-slate-500">
              This page will report your <b className="font-semibold text-slate-700">ad spend</b> — the
              money you pay Meta and Google to generate leads. It has no data because no ad
              account is connected to LeadPilot yet, and that integration is still on the
              roadmap.
            </p>
            <p className="mx-auto max-w-lg text-sm text-slate-500">
              It is <b className="font-semibold text-slate-700">not</b> about calling campaigns.
              Who is calling which leads lives under{" "}
              <span className="font-medium text-slate-600">Leads</span> and{" "}
              <span className="font-medium text-slate-600">Telecallers</span>.
            </p>
          </div>
          <div className="mt-1 flex items-center gap-2 rounded-full bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-500">
            <PlugZap className="size-3.5" />
            No Meta or Google Ads account connected
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900">What will appear here</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Once an ad account is connected. Nothing below is being measured today.
          </p>
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {PLANNED.map((f) => (
              <div key={f.title}>
                <dt className="text-sm font-semibold text-slate-800">{f.title}</dt>
                <dd className="mt-0.5 text-sm text-slate-500">{f.body}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
