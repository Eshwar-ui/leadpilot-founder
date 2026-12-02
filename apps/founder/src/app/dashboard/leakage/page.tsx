"use client";

// One Leakage page: wasted leads (never worked) and zombie leads (stalled
// mid-pipeline), together. The two original routes still work for old links.

import LeadWastagePage from "./wastage/page";
import ZombieLeadsPage from "./zombie/page";

export default function LeakagePage() {
  return (
    <div className="flex flex-col divide-y divide-slate-200">
      <section aria-label="Lead wastage">
        <LeadWastagePage />
      </section>
      <section aria-label="Zombie leads">
        <ZombieLeadsPage />
      </section>
    </div>
  );
}
