import { DemoStage } from "@/components/homepage/demos";
import { Booth, Section } from "@/components/homepage/kit";

export function Releases() {
  return (
    <Section id="releases" title="Your releases by month.">
      <Booth cube="Releases" className="max-[613px]:aspect-[358/454]">
        <DemoStage demo="releases" />
      </Booth>
    </Section>
  );
}
