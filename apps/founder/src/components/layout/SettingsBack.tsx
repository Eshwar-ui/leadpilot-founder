import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The "back to Settings" link every settings sub-page opens with. */
export function SettingsBack() {
  return (
    <div className="px-4 pt-6 sm:px-6 lg:px-8">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-primary-600">
        <ArrowLeft className="size-3.5" /> Settings
      </Link>
    </div>
  );
}
