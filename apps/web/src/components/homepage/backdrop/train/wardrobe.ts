import type { Palette } from "./palette";
import { FIGURES } from "./people";
import type { Figure } from "./people";
import { sheet, stamp } from "./pixels";
import type { Pen } from "./pixels";
import { PROFILE, drawProfile } from "./profile";

type Facing = "away" | "toward" | "left" | "right";

export type Pose = {
  readonly figure: Figure;
  readonly goods: string;
  readonly facing: Facing;
  /** How far the person has walked, in pixels. Standing people have none. */
  readonly walked?: number;
};

const LEGS = 7;
const STRIDE = 4.5;

const colorsOf = ({ people, person }: Palette, goods: string) => ({
  H: people.hair,
  S: people.skin,
  C: people.coat,
  D: people.coatShade,
  P: people.legs,
  Q: people.legsShade,
  W: people.shoes,
  B: goods,
  G: `color-mix(in srgb, ${goods}, #000 22%)`,
  K: person,
  L: "#ffffff",
});

/** Turns the back of a head into a face, by the skin that shows under the fringe. */
function faceOf(row: string, index: number): string {
  if (index < 3 || index > 5) return row;
  const from = row.search(/[HKS]/);
  const to = row.search(/[HKS][^HKS]*$/) + 1;
  if (to - from < 5) return row;
  const face = "S".repeat(to - from - 2);
  const eyed = index === 4 ? `K${face.slice(2)}K` : face;
  return `${row.slice(0, from + 1)}${eyed}${row.slice(to - 1)}`;
}

/** Someone who faces the train or us. `step` lifts one foot, then the other. */
function drawUpright(palette: Palette, { figure, goods, facing }: Pose, step: number) {
  const plain: readonly string[] = FIGURES[figure];
  const rows = facing === "toward" ? plain.map(faceOf) : plain;
  const width = rows[0]?.length ?? 0;
  const pen = sheet(width, rows.length + 1);
  const colors = colorsOf(palette, goods);
  const knee = rows.length - LEGS;
  const middle = Math.floor(width / 2);
  const legs = rows.slice(knee);
  stamp(pen, rows.slice(knee - 1, knee), colors, 0, knee);
  stamp(pen, rows.slice(0, knee), colors, 0, step === 2 ? 0 : 1);
  const left = legs.map((row) => row.slice(0, middle));
  const right = legs.map((row) => row.slice(middle));
  stamp(pen, left, colors, 0, knee + (step === 1 ? 0 : 1));
  stamp(pen, right, colors, middle, knee + (step === 2 ? 0 : 1));
  return pen.canvas;
}

function drawSideways(palette: Palette, { figure, goods, facing }: Pose, step: number) {
  const pen = sheet(PROFILE.width, PROFILE.height);
  if (facing === "left") {
    pen.translate(PROFILE.width, 0);
    pen.scale(-1, 1);
  }
  drawProfile(pen, colorsOf(palette, goods), figure, step);
  return pen.canvas;
}

function stepOf({ facing, walked }: Pose): number {
  if (walked === undefined) return 0;
  const beat = Math.floor(walked / STRIDE);
  return facing === "left" || facing === "right" ? beat % 4 : 1 + (beat % 2);
}

/** Draws people from a cache, because the same few poses come back every frame. */
export class Wardrobe {
  readonly #drawn = new Map<string, HTMLCanvasElement>();
  readonly #palette: Palette;

  constructor(palette: Palette) {
    this.#palette = palette;
  }

  draw(pen: Pen, pose: Pose, center: number, feet: number) {
    const step = stepOf(pose);
    const key = `${pose.figure} ${pose.goods} ${pose.facing} ${step}`;
    const sideways = pose.facing === "left" || pose.facing === "right";
    const canvas =
      this.#drawn.get(key) ?? (sideways ? drawSideways : drawUpright)(this.#palette, pose, step);
    this.#drawn.set(key, canvas);
    pen.drawImage(canvas, Math.round(center - canvas.width / 2), Math.round(feet - canvas.height));
  }
}
