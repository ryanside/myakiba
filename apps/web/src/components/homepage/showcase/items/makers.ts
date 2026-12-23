import type { CubeName } from "../cubes";
import type { Group } from "../gl/group";
import type { Painter } from "../toon";
import type { Cast } from "./cast";
import { makeFigure, makeMecha, makePlush } from "./figure";
import {
  makeBlindBox,
  makeBooks,
  makeCalendar,
  makeKeycaps,
  makeParcels,
  makePig,
  makePodium,
  makePuzzle,
} from "./things";

/** What stands in each cube. Only the stages that draw it load this. */
export const MAKERS = {
  Search: makeKeycaps,
  Wishlist: makePlush,
  Lists: makeBooks,
  Collection: makeFigure,
  Orders: makeParcels,
  Releases: (paint) => makeCalendar(paint, new Date()),
  Expenses: makePig,
  Analytics: makePodium,
  "How it works": makePuzzle,
  Questions: makeBlindBox,
  "Next preorder": makeMecha,
} as const satisfies Record<CubeName, (paint: Painter, cast: Cast) => Group>;
