import { DemoStage } from "@/components/homepage/demos";
import { Booth, SplitSection } from "@/components/homepage/kit";

export function Analytics() {
  return (
    <SplitSection
      words="right"
      id="analytics"
      title="See which artists and characters you own most."
      line="Open any artist, character, origin or company to see everything you own from them."
    >
      <Booth cube="Analytics" className="max-[613px]:aspect-[358/350] xl:aspect-[358/350]">
        <DemoStage demo="analytics" />
      </Booth>
    </SplitSection>
  );
}
