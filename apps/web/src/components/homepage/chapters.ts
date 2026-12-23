import { CUBES } from "@/components/homepage/showcase/cubes";
import type { CubeName } from "@/components/homepage/showcase/cubes";

/** One part of the page. Its cube on the wall, its item on the turntable and its colour agree. */
export type Chapter = {
  readonly id: string;
  readonly name: string;
  readonly cube: CubeName;
  readonly color: string;
};

export function colorOf(name: CubeName): string {
  return CUBES.find((cube) => cube.name === name)?.back ?? "transparent";
}

const chapter = (id: string, cube: CubeName, name: string = cube): Chapter => ({
  id,
  name,
  cube,
  color: colorOf(cube),
});

export const CHAPTERS = [
  chapter("how-it-works", "How it works"),
  chapter("collection", "Collection"),
  chapter("orders", "Orders"),
  chapter("releases", "Releases"),
  chapter("expenses", "Expenses"),
  chapter("analytics", "Analytics"),
  chapter("more", "Wishlist", "Also in myakiba"),
  chapter("faqs", "Questions"),
] as const satisfies readonly Chapter[];
