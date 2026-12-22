import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import {
  drawLid,
  drawMachine,
  drawSign,
  drawSignalPole,
  drawUtilityPole,
  LENS,
  lensesOn,
  machinesFrom,
  machinesOn,
  signOn,
} from "./furniture";
import { GREEN, halo, RED, streak, WHITE } from "./glow";
import type { Street } from "./layout";
import type { Palette } from "./palette";

/** The ground floor under the app window: shutters between narrow piers. */
function drawWall(pen: Pen, palette: Palette, street: Street) {
  const { window, wall, scale } = street;
  const { left, right, bottom } = window;
  const beam = Math.round(14 * scale);
  const inner = right - left - 8;
  const bays = Math.max(1, Math.round(inner / (260 * scale)));
  const bay = inner / bays;
  for (let i = 0; i < bays; i++) {
    const from = Math.round(left + 4 + i * bay);
    const to = Math.round(left + 4 + (i + 1) * bay);
    box(pen, palette.line, from, bottom, 1, wall - bottom);
    box(pen, palette.line, to - 1, bottom, 1, wall - bottom);
    box(pen, palette.line, from + 5, bottom + beam, to - from - 10, 1);
    box(pen, palette.line, from + 5, bottom + beam, 1, wall - bottom - beam);
    box(pen, palette.line, to - 6, bottom + beam, 1, wall - bottom - beam);
    for (let y = bottom + beam + 5; y < wall - 8; y += 5) {
      box(pen, palette.faint, from + 7, y, to - from - 14, 1);
    }
    box(pen, palette.line, from + 6, wall - 6, to - from - 12, 1);
    box(pen, palette.line, Math.round((from + to) / 2) - 7, wall - 10, 14, 2);
  }
}

function drawGround(pen: Pen, palette: Palette, street: Street) {
  const { width, height, wall, road, lane, scale, zebra, stop, small } = street;
  const kerb = road - Math.round(9 * scale);
  box(pen, palette.page, 0, wall, width, height - wall);
  box(pen, palette.line, 0, wall, width, 1);
  for (let x = Math.round(20 * scale); x < width; x += Math.round(60 * scale)) {
    box(pen, palette.faint, x, wall + 1, 1, kerb - wall - 1);
  }
  box(pen, palette.steelShade, 0, kerb, width, road - kerb);
  box(pen, palette.night ? palette.steel : palette.line, 0, kerb, width, 1);
  for (let x = Math.round(44 * scale); x < width; x += Math.round(90 * scale)) {
    box(pen, palette.line, x, kerb + 1, 1, road - kerb - 1);
  }

  let bar = Math.round(11 * scale);
  for (let y = road + Math.round(8 * scale); y < height; y += Math.round(bar * 1.9)) {
    box(pen, palette.paint, zebra.left, y, zebra.right - zebra.left, Math.round(bar));
    bar *= 1.06;
  }
  const dash = lane + Math.round(66 * scale);
  if (!small) {
    const line = stop + Math.round(18 * scale);
    box(pen, palette.paint, line, road + 5, Math.round(32 * scale), dash - road - 8);
    for (let x = line - Math.round(20 * scale); x > -200; x -= Math.round(260 * scale)) {
      box(pen, palette.paint, x - Math.round(150 * scale), dash, Math.round(150 * scale), 5);
    }
  }
  drawLid(pen, palette, small ? 44 : machinesFrom(street), dash + 24, Math.round(34 * scale));
  const after = small ? width : zebra.right + Math.round(60 * scale);
  for (let x = after; x < width; x += Math.round(260 * scale)) {
    box(pen, palette.paint, x, dash, Math.round(150 * scale), 5);
  }
}

/** Machines and signals light the wall they stand on and lie long on the wet road. */
function lightStreet(pen: Pen, street: Street) {
  const { road, wall, height, scale } = street;
  for (const { left, top, width: across, height: tall } of machinesOn(street)) {
    const x = left + across / 2;
    halo(pen, WHITE, x, top + tall * 0.3, across * 1.15, tall * 0.7, 0.36);
    halo(pen, WHITE, x, wall + 4, across * 1.2, 15 * scale + 8, 0.75);
    streak(pen, WHITE, x, road, across * 0.56, (height - road) * 0.9, 0.5);
  }
  const sign = signOn(street);
  if (!sign) return;
  const x = sign.left + sign.width / 2;
  halo(pen, WHITE, x, sign.top + sign.height / 2, 46, 134, 0.4);
  streak(pen, WHITE, x, road, 26, height - road, 0.55);
  streak(pen, RED, x, road, 14, (height - road) * 0.5, 0.6);
}

/** Everything that stands still. */
export function paintStreet(
  pen: Pen,
  palette: Palette,
  street: Street,
  sign: HTMLImageElement | undefined,
) {
  drawUtilityPole(pen, palette, street);
  drawWall(pen, palette, street);
  drawGround(pen, palette, street);
  if (palette.night) lightStreet(pen, street);
  for (const [i, machine] of machinesOn(street).entries()) drawMachine(pen, palette, machine, i);
  drawSignalPole(pen, palette, street);
  if (sign) drawSign(pen, palette, street, sign);
}

/** What the lit lens throws on the air around it and on the road. */
export function lightSignal(pen: Pen, street: Street, crossing: boolean) {
  const { left, stop, walk } = lensesOn(street);
  const x = left + LENS / 2;
  const color = crossing ? GREEN : RED;
  halo(pen, color, x, (crossing ? walk : stop) + LENS / 2, 26, 26, 0.5);
  streak(pen, color, x, street.road, 8, street.height - street.road, 0.8);
}
