import { SectionTabs, TELECALLER_TABS } from "@/components/layout/SectionTabs";

// Manage Team lives at /dashboard/team (older links point here), but it is
// one of the Telecallers tabs.
export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TELECALLER_TABS} label="Telecaller pages" />
      {children}
    </>
  );
}
