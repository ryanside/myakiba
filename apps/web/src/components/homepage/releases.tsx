import { lazy } from "react";
import { ReleaseCalendarDemo } from "@/components/demos/release-calendar";
import { DemoStage, HomeSection, SectionHead } from "@/components/homepage/kit";

const Station = lazy(() => import("@/components/homepage/backdrop/train"));

export function Releases() {
  return (
    <HomeSection id="releases" labelledBy="releases-title" scene={<Station place="section" />}>
      <SectionHead id="releases-title" title="A calendar of your releases." align="split">
        Click a day on the release calendar to see what comes out on that date.
      </SectionHead>
      <DemoStage Demo={ReleaseCalendarDemo} className="md:px-6 lg:px-10" />
    </HomeSection>
  );
}
