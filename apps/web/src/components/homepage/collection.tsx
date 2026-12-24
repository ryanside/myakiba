import { BoothFigure, Section } from "@/components/homepage/kit";

export function Collection() {
  return (
    <Section id="collection" title="Manage what you own and what you paid.">
      <div className="grid gap-x-5 gap-y-10 xl:grid-cols-[1.42fr_1fr]">
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "editing",
            title: "Hide, resize, move and pin columns",
          }}
          className="min-w-0 xl:col-span-2"
        />
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "score",
            title: "Edit details in place",
            caption: "Change one item or fill in the same value for several.",
          }}
          className="home-tile home-tile-beside min-w-0"
          boothClassName="max-[613px]:aspect-[358/318] min-[614px]:aspect-[960/395] xl:aspect-auto xl:h-[23rem]"
        />
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "layouts",
            title: "Different views",
          }}
          className="home-tile home-tile-above min-w-0"
          boothClassName="max-[613px]:aspect-[358/318] xl:aspect-auto xl:h-[23rem]"
        />
      </div>
    </Section>
  );
}
