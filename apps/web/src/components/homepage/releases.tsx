import { ReleaseCalendarDemo } from "@/components/demos/release-calendar";
import { DemoStage, HomeSection, SectionHead, Tile } from "@/components/homepage/kit";

export function Releases() {
  return (
    <HomeSection id="releases" labelledBy="releases-title">
      <SectionHead id="releases-title" title="A calendar of your releases." align="split">
        Click a day on the release calendar to see what comes out on that date.
      </SectionHead>
      <Tile sign="pink" className="md:px-6 lg:px-10 lg:pt-4">
        <DemoStage Demo={ReleaseCalendarDemo} />
      </Tile>
    </HomeSection>
  );
}
