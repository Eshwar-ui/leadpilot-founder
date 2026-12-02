import { SectionTabs, TELECALLER_TABS } from "@/components/layout/SectionTabs";

export default function TelecallersLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TELECALLER_TABS} label="Telecaller pages" />
      {children}
    </>
  );
}
