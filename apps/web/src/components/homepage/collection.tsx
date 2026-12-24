import { BoothRow } from "@/components/homepage/booth-row";
import { BoothFigure, Section } from "@/components/homepage/kit";

export function Collection() {
  return (
    <Section id="collection" title="Manage your collection.">
      <div className="grid gap-y-10">
        <BoothFigure
          item={{
            cube: "Collection",
            demo: "editing",
            title: "Track prices, shops, orders and dates",
          }}
          boothClassName="max-[613px]:aspect-[358/318]"
        />
        <div className="min-w-0">
          <BoothRow
            items={[
              {
                cube: "Collection",
                demo: "score",
                title: "Edit details in place",
              },
              {
                cube: "Collection",
                demo: "layouts",
                title: "Table, Grid, and Gallery views",
              },
            ]}
          />
        </div>
      </div>
    </Section>
  );
}
