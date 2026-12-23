import { AnalyticsExpandDemo } from "@/components/demos/analytics-expand";
import { Booth, Caption, DemoStage, PageWindow, Section } from "@/components/homepage/kit";

export function Analytics() {
  return (
    <Section
      id="analytics"
      title="See which artists and characters you own most."
      line="Artists, characters, origins and companies, ranked by count and by spend."
    >
      <PageWindow name="analytics" />
      <figure className="mt-10 md:mt-14">
        <Booth cube="Analytics" className="max-[613px]:aspect-[358/350]">
          <DemoStage Demo={AnalyticsExpandDemo} className="mx-auto max-w-[58rem]" />
        </Booth>
        <figcaption className="mt-4">
          <Caption title="Open any artist, character, origin or company.">
            See everything you own from them.
          </Caption>
        </figcaption>
      </figure>
    </Section>
  );
}
