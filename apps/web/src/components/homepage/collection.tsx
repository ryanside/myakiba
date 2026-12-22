import { CollectionLayoutsDemo } from "@/components/demos/collection-layouts";
import { ScoreCloseupDemo } from "@/components/demos/score-closeup";
import {
  DemoStage,
  HEADING,
  HomeSection,
  SectionHead,
  Split,
  Tile,
} from "@/components/homepage/kit";
import { cn } from "@/lib/utils";

export function Collection() {
  return (
    <>
      <HomeSection id="collection" labelledBy="collection-title">
        <SectionHead
          id="collection-title"
          title="Everything you own, priced and scored."
          align="split"
        >
          Switch from a compact table to a full table, grid or gallery view at any time.
        </SectionHead>
        <Tile tone="lilac" className="md:px-6 lg:px-10 lg:pt-4">
          <DemoStage Demo={CollectionLayoutsDemo} />
        </Tile>
      </HomeSection>
      <HomeSection labelledBy="score-title">
        <Split tone="sky" Demo={ScoreCloseupDemo} className="lg:h-[33rem]">
          <h2 id="score-title" className={cn(HEADING, "max-w-sm")}>
            Edit details in place.
          </h2>
          <p className="max-w-sm text-base text-pretty text-muted-foreground md:text-lg">
            Prices, scores, counts, releases, shops and dates.
          </p>
        </Split>
      </HomeSection>
    </>
  );
}
