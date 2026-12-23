import { ExpensesPresetsDemo } from "@/components/demos/expenses-presets";
import { Booth, Caption, DemoStage, PageWindow, Section } from "@/components/homepage/kit";

export function Expenses() {
  return (
    <Section
      id="expenses"
      title="What you’ve spent, and what’s still unpaid."
      line="Break down spend by month, shop, category and shipping method. Unpaid orders keep their own total."
    >
      <PageWindow name="expenses" />
      <figure className="mt-10 md:mt-14">
        <Booth cube="Expenses">
          <DemoStage Demo={ExpensesPresetsDemo} className="home-crop" />
        </Booth>
        <figcaption className="mt-4">
          <Caption title="See where your money has gone">
            By month, shop, category and shipping method.
          </Caption>
        </figcaption>
      </figure>
    </Section>
  );
}
