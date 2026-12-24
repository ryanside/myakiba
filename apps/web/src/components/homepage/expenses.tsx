import { DemoStage } from "@/components/homepage/demos";
import { Booth, SplitSection } from "@/components/homepage/kit";

export function Expenses() {
  return (
    <SplitSection
      words="left"
      id="expenses"
      title="What you’ve spent, and what’s still unpaid."
      line="Break down spend by month, shop, category and shipping method."
    >
      <Booth cube="Expenses" className="max-[613px]:aspect-[358/350] xl:aspect-[358/350]">
        <DemoStage demo="expenses" />
      </Booth>
    </SplitSection>
  );
}
