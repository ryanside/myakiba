import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { AMBER, CREAM, GOLD, RED, TEAL, givenBack, shineOf } from "../lamps";
import type { Lamp } from "../lamps";
import { settleShine } from "../side-street/shine";
import type { Shine } from "../side-street/shine";
import type { Rgb } from "./sprite";
import { SUN } from "./street";
import type { Street } from "./street";

/** How the light changes the tone of a dot of road. */
type OnRoad = (tone: number, column: number, row: number) => Rgb;

/** The shops at the street's edges, out of sight, and the lamp over the crossing. */
function poolsOf({ width, height, building, crosswalks }: Street): readonly Lamp[] {
  const wide = Math.max(190, Math.min(540, width * 0.32));
  const open = crosswalks[0]?.y ?? height;
  return [
    { x: -wide * 0.12, y: open + wide * 0.18, reach: wide, color: AMBER },
    { x: width + wide * 0.1, y: open - wide * 0.12, reach: wide, color: RED },
    { x: width * 0.52, y: open - wide * 0.15, reach: wide * 0.76, color: CREAM },
    {
      x: -wide * 0.1,
      y: building.top + (building.bottom - building.top) * 0.5,
      reach: wide * 0.6,
      color: TEAL,
    },
    {
      x: width + wide * 0.1,
      y: building.top + (building.bottom - building.top) * 0.42,
      reach: wide * 0.6,
      color: GOLD,
    },
  ];
}

/** By night: what the shops and the lamp throw on the road. Fresh paint gives back more of it. */
export function lampsOver(street: Street): OnRoad {
  const lit = shineOf(poolsOf(street));
  const shine: Shine = (column, row) =>
    lit((column + 0.5) * street.scale, (row + 0.5) * street.scale);
  return (tone, column, row) => {
    const [r, g, b] = settleShine(shine, column, row, 2);
    return [givenBack(tone, r), givenBack(tone, g), givenBack(tone, b)];
  };
}

/** How tall the app window stands, in art pixels, and how much longer its shade is while it fades. */
const BUILDING = 44;
const FADE = 1.7;
/** How dark the shade gets. */
const SHADE = 0.18;

/** By day: the shade of the app window and of the houses to the left, softer the further it falls. */
export function shadeOver({ building, scale, width, height, crosswalks }: Street): OnRoad {
  const fall = { x: BUILDING * SUN.x * scale * FADE, y: BUILDING * SUN.y * scale * FADE };
  const inset = 6 * scale;
  const [left, top] = [building.left + inset, building.top + inset];
  const [right, bottom] = [building.right - inset, building.bottom - inset];
  const open = crosswalks[0]?.y ?? height;
  const wide = width * 0.29;
  // It starts level with the window's top, so it never reaches the heading.
  const lean = wide / Math.max(1, open - building.top);
  const shade: Field = (column, row) => {
    const x = (column + 0.5) * scale;
    const y = (row + 0.5) * scale;
    const near = Math.max(0, (x - right) / fall.x, (y - bottom) / fall.y);
    const far = Math.min((x - left) / fall.x, (y - top) / fall.y);
    const window = far < near ? 0 : Math.min(1, (far - near) * 4) * (1 - near) * 1.4;
    const houses = (wide + (y - open) * lean - x) / wide;
    return Math.max(window, Math.min(1, houses));
  };
  return (tone, column, row) => {
    const seen = tone * (1 - SHADE * settle(shade, column, row));
    return [seen, seen, seen];
  };
}
