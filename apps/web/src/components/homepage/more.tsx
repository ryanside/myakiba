import { CommandMenuDemo } from "@/components/demos/command-menu";
import { ListAnythingDemo } from "@/components/demos/list-anything";
import { WishlistRankDemo } from "@/components/demos/wishlist-rank";
import { HomeSection, SectionHead, TileRow } from "@/components/homepage/kit";
import type { TileItem } from "@/components/homepage/kit";

const TILES: readonly [TileItem, TileItem, TileItem] = [
  { tone: "rose", Demo: WishlistRankDemo, title: "A wishlist you arrange yourself" },
  {
    tone: "peach",
    Demo: ListAnythingDemo,
    title: "Lists that hold items, orders and what you own",
  },
  {
    tone: "sky",
    Demo: CommandMenuDemo,
    title: "Search with ⌘K",
    caption: "Jump to any page, order or item you own.",
  },
];

export function More() {
  return (
    <HomeSection id="more" labelledBy="more-title">
      <SectionHead id="more-title" title="Also in myakiba." align="center">
        A wishlist, private lists and ⌘K search.
      </SectionHead>
      <TileRow tiles={TILES} />
    </HomeSection>
  );
}
