import { CommandMenuDemo } from "@/components/demos/command-menu";
import { ListAnythingDemo } from "@/components/demos/list-anything";
import { WishlistRankDemo } from "@/components/demos/wishlist-rank";
import { BoothRow } from "@/components/homepage/booth-row";
import { Section } from "@/components/homepage/kit";

export function More() {
  return (
    <Section id="more" title="Also in myakiba." line="A wishlist, private lists and ⌘K search.">
      <BoothRow
        items={[
          {
            cube: "Wishlist",
            Demo: WishlistRankDemo,
            title: "A wishlist you arrange yourself",
            caption: "Drag items into place, or filter by Upcoming and Released.",
          },
          {
            cube: "Lists",
            Demo: ListAnythingDemo,
            title: "Lists for more than items",
            caption: "Add items, orders and what you own to several lists, and reorder by hand.",
          },
          {
            cube: "Search",
            Demo: CommandMenuDemo,
            title: "Search with ⌘K",
            caption: "Jump to any page, order or item you own.",
          },
        ]}
      />
    </Section>
  );
}
