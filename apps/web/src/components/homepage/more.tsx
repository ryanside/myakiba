import { BoothRow } from "@/components/homepage/booth-row";
import { Section } from "@/components/homepage/kit";

export function More() {
  return (
    <Section id="more" title="Also in myakiba.">
      <BoothRow
        items={[
          {
            cube: "Wishlist",
            demo: "wishlist",
            title: "Wishlist",
            caption: "See release dates and list prices for the items you want.",
          },
          {
            cube: "Lists",
            demo: "lists",
            title: "Lists",
            caption: "Organize items and orders into lists.",
          },
          {
            cube: "Search",
            demo: "search",
            title: "Search",
            caption: "Jump to a page, list, order or item from anywhere in the app.",
          },
        ]}
      />
    </Section>
  );
}
