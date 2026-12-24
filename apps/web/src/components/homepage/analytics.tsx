import { DemoStage } from "@/components/homepage/demos";
import { Booth, SplitSection } from "@/components/homepage/kit";

export function Analytics() {
  return (
    <SplitSection
      words="right"
      id="analytics"
      title="See which artists and characters you collect most."
      line="Ranked by count and by spend."
    >
      <Booth cube="Analytics" className="max-[613px]:aspect-[358/350] xl:aspect-[440/350]">
        <DemoStage demo="analytics" />
      </Booth>
    </SplitSection>
  );
}
