import { lazy } from "react";
import { CollectionLayoutsDemo } from "@/components/demos/collection-layouts";
import { ScoreCloseupDemo } from "@/components/demos/score-closeup";
import { HomeSection, INSET, SectionHead, TilePair } from "@/components/homepage/kit";
import { PageWindow } from "@/components/homepage/page-window";
import { cn } from "@/lib/utils";

const Itasha = lazy(() => import("@/components/homepage/backdrop/itasha"));

export function Collection() {
  return (
    <>
      <HomeSection id="collection" labelledBy="collection-title" scene={<Itasha />}>
        <SectionHead
          id="collection-title"
          title="Everything you own, priced and scored."
          align="split"
        >
          Switch from a compact table to a full table, grid or gallery view at any time.
        </SectionHead>
        <div className={cn(INSET, "px-2 pb-[23rem] sm:pb-[34rem]")}>
          <PageWindow name="collection" />
        </div>
      </HomeSection>
      <HomeSection labelledBy="collection-title">
        <TilePair
          tiles={[
            {
              sign: "pink",
              Demo: CollectionLayoutsDemo,
              title: "Browse your collection the way you want",
            },
            {
              sign: "cyan",
              Demo: ScoreCloseupDemo,
              title: "Edit details in place",
              caption: "Prices, scores, counts, releases, shops and dates.",
            },
          ]}
        />
      </HomeSection>
    </>
  );
}
