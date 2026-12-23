import { CollectionLayoutsDemo } from "@/components/demos/collection-layouts";
import { ScoreCloseupDemo } from "@/components/demos/score-closeup";
import { BoothPair, PageWindow, Section } from "@/components/homepage/kit";

export function Collection() {
  return (
    <Section
      id="collection"
      title="Everything you own, priced and scored."
      line="Switch from a compact table to a full table, grid or gallery view at any time."
    >
      <PageWindow name="collection" />
      <BoothPair
        items={[
          {
            cube: "Collection",
            Demo: CollectionLayoutsDemo,
            title: "Browse your collection the way you want",
            caption: "Hide, resize and pin columns, or switch the gallery to masonry.",
          },
          {
            cube: "Collection",
            Demo: ScoreCloseupDemo,
            title: "Edit details in place",
            caption: "Prices, scores, counts, releases, shops and dates.",
          },
        ]}
      />
    </Section>
  );
}
