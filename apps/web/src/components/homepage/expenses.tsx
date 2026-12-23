import { DemoStage } from "@/components/homepage/demos";
import { Booth, Section } from "@/components/homepage/kit";

export function Expenses() {
  return (
    <Section
      id="expenses"
      title="What you’ve spent, and what’s still unpaid."
      line="Break down spend by month, shop, category and shipping method. Unpaid orders keep their own total."
    >
      <Booth cube="Expenses">
        <DemoStage demo="expenses" className="home-crop" />
      </Booth>
    </Section>
  );
}
