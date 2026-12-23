import { ReleaseCalendarDemo } from "@/components/demos/release-calendar";
import { Booth, DemoStage, Section } from "@/components/homepage/kit";

export function Releases() {
  return (
    <Section
      id="releases"
      title="A calendar of your releases."
      line="Click a day on the release calendar to see what comes out on that date."
    >
      <Booth cube="Releases" className="max-[613px]:aspect-[358/350]">
        <DemoStage Demo={ReleaseCalendarDemo} />
      </Booth>
    </Section>
  );
}
