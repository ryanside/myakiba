import { BoothRow } from "@/components/homepage/booth-row";
import { BoothFigure, Section } from "@/components/homepage/kit";

export function Orders() {
  return (
    <Section
      id="orders"
      title="Group multiple items into one order."
      line="Each item has its own price, and they all share shipping and other fees."
    >
      <div className="grid gap-y-10">
        <BoothFigure
          item={{
            cube: "Orders",
            demo: "cascade",
            title: "Update an order and its items together",
          }}
          boothClassName="max-[613px]:aspect-[358/318]"
        />
        <div className="min-w-0">
          <BoothRow
            items={[
              {
                cube: "Orders",
                demo: "lifecycle",
                title: "Follow a preorder from Ordered to Owned",
                caption: "Mark it Paid before or after it ships.",
              },
              {
                cube: "Orders",
                demo: "fees",
                title: "Add fees as they come in",
                caption: "See each fee alongside the order total.",
              },
            ]}
          />
        </div>
      </div>
    </Section>
  );
}
