import { BoothFigure, Section } from "@/components/homepage/kit";

export function Collection() {
  return (
    <Section
      id="collection"
      title="Everything you own, priced and scored."
      line="Switch from a compact table to a full table, grid or gallery view at any time."
    >
      <div className="grid gap-y-10 xl:gap-y-14">
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "layouts",
            title: "Browse your collection the way you want",
            caption: "Hide, resize and pin columns, or switch the gallery to masonry.",
          }}
          boothClassName="max-[613px]:aspect-[358/318]"
        />
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "score",
            title: "Edit details in place",
            caption: "Prices, scores, counts, releases, shops and dates.",
          }}
          className="home-closeup"
          boothClassName="max-[613px]:aspect-[358/318] min-[614px]:aspect-[960/395] xl:aspect-auto xl:h-[28.75rem]"
        />
      </div>
    </Section>
  );
}
