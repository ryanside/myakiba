import { starOutline } from "../geometry";
import { plate } from "../gl/plates";
import { disc, turned } from "../gl/solids";
import { Group } from "../gl/group";
import type { Painter } from "../toon";
import { sculpted } from "./cast";
import type { Cast } from "./cast";

/** The scale figure: twin tails, a coat dress, a wink and a victory sign. */
export function makeFigure(paint: Painter, { figure, sheet }: Cast): Group {
  const group = new Group();
  const base = paint.mesh(
    turned(
      [
        [0, 0],
        [0.36, 0],
        [0.375, 0.015],
        [0.375, 0.05],
        [0.355, 0.07],
        [0, 0.07],
      ],
      64,
    ),
    "#ffffff",
  );
  const top = paint.mesh(disc(0.315, 0.012, 64), "#ffd21f");
  top.position.y = 0.072;
  const star = paint.mesh(plate(starOutline(5, 0.24, 0.12), 0.012, 0), "#ffffff");
  star.rotation.x = -Math.PI / 2;
  star.position.y = 0.082;
  const body = sculpted(paint, figure, sheet);
  body.position.set(0, 0.086, 0.06);
  body.rotation.y = -0.4;
  body.scale.setScalar(1.72);
  group.add(base, top, star, body);
  return group;
}

/** The plush of the same character, sitting. */
export function makePlush(paint: Painter, { plush, sheet }: Cast): Group {
  const group = new Group();
  const body = sculpted(paint, plush, sheet);
  body.rotation.y = -0.2;
  body.scale.setScalar(0.9);
  group.add(body);
  return group;
}

/** The next preorder: a robot kit. It stays unpainted until it ships. */
export function makeMecha(paint: Painter, { mecha, sheet }: Cast): Group {
  const group = new Group();
  const base = paint.mesh(
    turned(
      [
        [0, 0],
        [0.4, 0],
        [0.415, 0.015],
        [0.415, 0.04],
        [0.4, 0.055],
        [0, 0.055],
      ],
      64,
    ),
    "#ffffff",
  );
  const body = sculpted(paint, mecha, sheet);
  body.position.set(0.02, 0.055, 0);
  body.rotation.y = -0.3;
  body.scale.setScalar(1.55);
  group.add(base, body);
  return group;
}
