import { Group } from "./group";
import type { Material } from "./scene";
import type { Solid } from "./solids";
import { placed, reach } from "./space";
import type { Reach, Vector } from "./space";

/** A solid with its finish, or with one for each run of its corners. */
export class Mesh extends Group {
  readonly solid: Solid;
  readonly finishes: readonly Material[];
  /** The finishes of the shadows it throws. */
  readonly shadows: Material[] = [];

  constructor(solid: Solid, ...finishes: readonly Material[]) {
    super();
    this.solid = solid;
    this.finishes = finishes;
  }
}

/** How far a group's parts reach, from its lowest corner to its highest. Each part counts as the box
    it fits in. */
export function reachOf(group: Group): Reach {
  const corners: Vector[] = [];
  group.place();
  group.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const { low, high } = reach(part.solid.spots);
    for (const x of [low[0], high[0]])
      for (const y of [low[1], high[1]])
        for (const z of [low[2], high[2]]) corners.push(placed(part.world, [x, y, z]));
  });
  return reach(corners.flat());
}
