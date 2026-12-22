import { mixed, stepsDown } from "../../mix";
import { sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { TURNS, VIEW } from "./cars";
import type { Car, Garage } from "./cars";
import { beam, mark, pool, ring } from "./bands";
import { AMBER, halo, RED, shine, streak, WHITE } from "./glow";

/** How far a car's light reaches past its two ends, in pixels of the large set. */
const REACH = 190;

/** What one car throws on the road and into the air around it. */
export type Light = {
  readonly reach: number;
  /** Lies on the road, from the tyres down. Its first row is `rise` above them. */
  readonly road: HTMLCanvasElement;
  readonly rise: number;
  /** Which step of the reflection each row under `rise` moves with, when it is drawn in steps. */
  readonly step: readonly number[] | undefined;
  readonly air: HTMLCanvasElement;
  readonly brakeRoad: HTMLCanvasElement;
  readonly brakeAir: HTMLCanvasElement;
  readonly blinkAir: HTMLCanvasElement;
};

function drawCarOn(pen: Pen, { sheet: source }: Garage, car: Car, x: number, y: number) {
  const { width, height, top, wheel, hubs } = car;
  pen.drawImage(source, width * VIEW.night, top, width, height, x, y, width, height);
  for (const hub of hubs) {
    const left = Math.round(hub - wheel / 2);
    const from = [wheel * TURNS, top + height, wheel, wheel] as const;
    pen.drawImage(source, ...from, x + left, y + height - wheel, wheel, wheel);
  }
}

/** The car upside down on the wet road, fainter the further it lies from the tyres. */
function mirror(pen: Pen, garage: Garage, car: Car, x: number, y: number, depth: number) {
  const own = sheet(car.width, car.height);
  own.translate(0, car.height);
  own.scale(1, -1);
  drawCarOn(own, garage, car, 0, 0);
  const image = own.getImageData(0, 0, car.width, car.height);
  const rows = mixed()
    ? stepsDown(depth).flatMap(({ thick, tone }) => Array.from({ length: thick }, () => tone))
    : undefined;
  for (let at = 3; at < image.data.length; at += 4) {
    const row = Math.floor(at / 4 / car.width);
    const share = rows ? (rows[row] ?? 0) * 0.7 : 0.62 * (1 - row / car.height) ** 1.1;
    image.data[at] = (image.data[at] ?? 0) * share;
  }
  const flipped = sheet(car.width, car.height);
  flipped.putImageData(image, 0, 0);
  pen.drawImage(flipped.canvas, x, y);
}

/** A car's light in the mix: beams and rings in the air, pools and long marks on the road. */
function flatLightOf(garage: Garage, car: Car, depth: number): Light {
  const size = car.height / 116;
  const reach = Math.round(REACH * (size > 0.7 ? 1 : 0.64));
  const width = car.width + reach * 2;
  const rise = Math.round(16 * size);
  const [tail, head] = [reach + car.tail[0], reach + car.head[0]];
  const [headY, tailY] = [car.head[1] + 20, car.tail[1] + 20];
  const lamp = (x: number, y: number, across: number, tall: number) => ({
    left: Math.round(x - across / 2),
    top: Math.round(y - tall / 2),
    width: across,
    height: tall,
  });
  const [road, air, brakeRoad, brakeAir, blinkAir] = [
    sheet(width, depth + rise),
    sheet(width, car.height + 20),
    sheet(width, depth + rise),
    sheet(width, car.height + 20),
    sheet(width, car.height + 20),
  ];

  mirror(road, garage, car, reach, rise, depth);
  pool(road, car.tube, reach + car.width / 2, Math.round(rise * 0.7), car.width * 0.54, 17 * size);
  const ahead = reach + car.nose + reach * 0.44;
  pool(road, WHITE, ahead, rise + Math.round(5 * size), reach * 0.42, 7 * size, 0.7);
  mark(road, WHITE, head + 4, rise, 15 * size, depth, 0.95);
  mark(road, RED, tail, rise, 12 * size, depth, 0.75);

  beam(air, WHITE, head + 2, headY, reach * 0.62, size);
  ring(air, WHITE, lamp(head, headY, 12 * size, 5 * size), 9 * size, 0.62, 3);
  ring(air, RED, lamp(tail, tailY, 9 * size, 6 * size), 9 * size, 0.6, 3);

  mark(brakeRoad, RED, tail, rise, 24 * size, depth, 1);
  ring(brakeAir, RED, lamp(tail, tailY, 11 * size, 8 * size), 20 * size, 0.95);
  ring(
    blinkAir,
    AMBER,
    lamp(head - 6 * size, headY + 8 * size, 6 * size, 4 * size),
    12 * size,
    0.8,
    3,
  );
  ring(blinkAir, AMBER, lamp(tail, tailY, 7 * size, 5 * size), 12 * size, 0.75, 3);
  return {
    reach,
    rise,
    step: stepsDown(depth).flatMap(({ thick }, i) => Array.from({ length: thick }, () => i)),
    road: road.canvas,
    air: air.canvas,
    brakeRoad: brakeRoad.canvas,
    brakeAir: brakeAir.canvas,
    blinkAir: blinkAir.canvas,
  };
}

function lightOf(garage: Garage, car: Car, depth: number): Light {
  if (mixed()) return flatLightOf(garage, car, depth);
  const size = car.height / 116;
  const reach = Math.round(REACH * (size > 0.7 ? 1 : 0.64));
  const width = car.width + reach * 2;
  const rise = Math.round(16 * size);
  const middle = reach + car.width / 2;
  const [tail, head] = [reach + car.tail[0], reach + car.head[0]];
  const nose = reach + car.nose;

  const road = sheet(width, depth + rise);
  mirror(road, garage, car, reach, rise, depth);
  const half = car.width * 0.56;
  shine(road, car.tube, (x, y) => {
    const across = Math.abs(x - middle) / half;
    const down = Math.abs(y - rise * 0.7) / (34 * size);
    return across >= 1 || down >= 1 ? 0 : 1.15 * (1 - across ** 4) * (1 - down) ** 1.6;
  });
  halo(road, WHITE, nose + reach * 0.42, rise + 6 * size, reach * 0.62, 26 * size, 1.05);
  streak(road, WHITE, head + 4, rise, 15 * size, depth, 0.95);
  streak(road, RED, tail, rise, 12 * size, depth, 0.75);

  const air = sheet(width, car.height + 20);
  const [headY, tailY] = [car.head[1] + 20, car.tail[1] + 20];
  shine(
    air,
    WHITE,
    (x, y) => {
      const out = (x - head - 6) / (reach * 0.6);
      if (out < 0 || out >= 1) return 0;
      const off = Math.abs(y - headY - out * 24 * size) / (6 + out * 20 * size);
      return off >= 1 ? 0 : 0.26 * (1 - out) * (1 - off ** 2);
    },
    head,
  );
  halo(air, WHITE, head + 6, headY, 26 * size, 22 * size, 0.85);
  halo(air, RED, tail, tailY, 18 * size, 18 * size, 0.55);

  const brakeRoad = sheet(width, depth + rise);
  streak(brakeRoad, RED, tail, rise, 24 * size, depth, 1);
  const brakeAir = sheet(width, car.height + 20);
  halo(brakeAir, RED, tail, tailY, 38 * size, 32 * size, 0.95);
  const blinkAir = sheet(width, car.height + 20);
  halo(blinkAir, AMBER, head - 6 * size, headY + 8 * size, 24 * size, 20 * size, 0.8);
  halo(blinkAir, AMBER, tail, tailY, 22 * size, 20 * size, 0.7);
  return {
    reach,
    rise,
    step: undefined,
    road: road.canvas,
    air: air.canvas,
    brakeRoad: brakeRoad.canvas,
    brakeAir: brakeAir.canvas,
    blinkAir: blinkAir.canvas,
  };
}

/** The car's shadow on a sunny road, to the right of it. */
export function shadowOf(garage: Garage, car: Car): HTMLCanvasElement {
  const own = sheet(car.width, car.height);
  drawCarOn(own, garage, car, 0, 0);
  const { data } = own.getImageData(0, 0, car.width, car.height);
  const deep = Math.round(car.height * 0.34);
  const shadow = sheet(car.width + deep * 2, deep);
  shadow.fillRect(8, 0, car.nose - 12, 5);
  for (let y = 0; y < deep; y++) {
    const row = car.height - 1 - Math.round(y / 0.34);
    for (let x = 0; x < car.width; x++) {
      if ((data[(row * car.width + x) * 4 + 3] ?? 0) === 0) continue;
      shadow.fillRect(x + Math.round(y * 1.5), y, 1, 1);
    }
  }
  return shadow.canvas;
}

export const lightsOf = (garage: Garage, depth: number): ReadonlyMap<Car, Light> =>
  new Map(garage.cars.map((car) => [car, lightOf(garage, car, depth)]));
