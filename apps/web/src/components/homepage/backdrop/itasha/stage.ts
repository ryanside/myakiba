import { box, sheet, sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { TURNS, VIEW } from "./cars";
import type { Car, Garage } from "./cars";
import { drawSignal } from "./furniture";
import type { Street } from "./layout";
import { lightsOf, shadowOf } from "./lights";
import type { Light } from "./lights";
import type { Palette } from "./palette";
import { lightSignal, paintStreet } from "./street";
import { THANKS, Traffic } from "./traffic";
import type { Driver } from "./traffic";

export type Canvases = { readonly street: HTMLCanvasElement; readonly road: HTMLCanvasElement };

/** Half the width of the sheet the signal is drawn on. */
const SIGNAL = 34;

/** A steady stand-in for chance: how rough each row of the road is. */
const rough = (row: number) => {
  const wave = Math.sin(row * 91.7 + 4.1) * 9871.3;
  return wave - Math.floor(wave);
};

export class Stage {
  readonly street: Street;
  private readonly palette: Palette;
  private readonly garage: Garage;
  /** Kept from stage to stage, so a new theme does not send the cars back. */
  readonly traffic: Traffic;
  private readonly pen: Pen;
  private readonly lights: ReadonlyMap<Car, Light>;
  private readonly shadows: ReadonlyMap<Car, HTMLCanvasElement>;
  private readonly signals: ReadonlyMap<boolean, HTMLCanvasElement>;
  private seconds = 0;

  constructor(
    canvases: Canvases,
    street: Street,
    palette: Palette,
    garage: Garage,
    traffic: Traffic | undefined,
  ) {
    this.street = street;
    this.palette = palette;
    this.garage = garage;
    this.traffic = traffic ?? new Traffic(street, garage.cars);
    paintStreet(sized(canvases.street, street.width, street.height), palette, street, garage.sign);
    this.pen = sized(canvases.road, street.width, street.height - street.window.bottom);
    this.lights = palette.night
      ? lightsOf(garage, street.height - street.lane)
      : new Map<Car, Light>();
    this.shadows = new Map(
      palette.night ? [] : garage.cars.map((car) => [car, shadowOf(garage, car)]),
    );
    this.signals = new Map([true, false].map((crossing) => [crossing, this.lit(crossing)]));
    this.draw();
  }

  tick(seconds: number): void {
    this.seconds += seconds;
    this.traffic.tick(seconds);
    this.draw();
  }

  /** A driver under the pointer says thanks. The place is in the street's own pixels. */
  hail(x: number, y: number): void {
    const { lane } = this.street;
    const met = this.traffic.drivers.find(
      ({ car, nose, hail }) =>
        hail === 0 && x < nose && x > nose - car.nose && y < lane && y > lane - car.height,
    );
    if (met) met.hail = THANKS;
  }

  private draw(): void {
    const { pen, street, traffic } = this;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
    pen.translate(0, -street.window.bottom);
    const signal = this.signals.get(traffic.crossing);
    if (signal) pen.drawImage(signal, street.signal - SIGNAL, street.window.bottom);
    for (const driver of traffic.drivers) this.drawUnder(driver);
    for (const driver of traffic.drivers) this.drawCar(driver);
  }

  /** The signal, and by night the light it throws. */
  private lit(crossing: boolean): HTMLCanvasElement {
    const { street, palette } = this;
    const own = sheet(SIGNAL * 2, street.height - street.window.bottom);
    const moved = {
      ...street,
      signal: SIGNAL,
      height: street.height - street.window.bottom,
      road: street.road - street.window.bottom,
      window: { ...street.window, bottom: 0 },
    };
    if (palette.night) lightSignal(own, moved, crossing);
    drawSignal(own, palette, moved, crossing);
    return own.canvas;
  }

  private leftOf({ nose, car }: Driver): number {
    return Math.round(nose) - car.nose;
  }

  private drawUnder(driver: Driver): void {
    const { pen, street } = this;
    const { car } = driver;
    const left = this.leftOf(driver);
    const light = this.lights.get(car);
    if (!light) {
      const [rear, front] = car.hubs;
      const belly = Math.round(car.wheel * 0.3);
      box(pen, "#242424", left + rear, street.lane - belly, front - rear, belly - 2);
      const shadow = this.shadows.get(car);
      pen.globalAlpha = 0.16;
      if (shadow) pen.drawImage(shadow, left, street.lane - 3);
      pen.globalAlpha = 1;
      return;
    }
    const { road, brakeRoad, rise, reach, step } = light;
    for (let row = 0; row < road.height; row++) {
      const deep = Math.max(0, row - rise);
      const wave = step ? (step[deep] ?? 0) * 1.9 : row * 0.55;
      const slip = step ? 0 : (rough(row) - 0.5) * Math.min(4, deep * 0.12);
      const sway = Math.sin(this.seconds * 1.7 + wave) * Math.min(2.2, deep * 0.05);
      const x = left - reach + Math.round(sway + slip);
      const y = street.lane - rise + row;
      pen.globalAlpha = deep === 0 || step ? 1 : 0.62 + 0.38 * rough(row + 300);
      pen.drawImage(road, 0, row, road.width, 1, x, y, road.width, 1);
      if (driver.braking || driver.speed === 0) {
        pen.drawImage(brakeRoad, 0, row, road.width, 1, x, y, road.width, 1);
      }
    }
    pen.globalAlpha = 1;
  }

  private drawCar(driver: Driver): void {
    const { pen, street, garage, palette } = this;
    const { car, nose } = driver;
    const { width, height, top, wheel, hubs } = car;
    const left = this.leftOf(driver);
    const floor = street.lane - height;
    const nod = driver.braking && driver.speed > 6 ? 1 : 0;
    const show = (view: number) => {
      pen.drawImage(
        garage.sheet,
        view * width,
        top,
        width,
        height,
        left,
        floor + nod,
        width,
        height,
      );
    };
    show(palette.night ? VIEW.night : VIEW.day);
    const stopping = driver.braking || driver.speed === 0;
    const blinking = this.traffic.blinks(driver);
    if (stopping) show(VIEW.brake);
    if (blinking) show(VIEW.blink);
    if (driver.hail > 0) show(VIEW.lamps);

    const spokes = garage.cars.indexOf(car) === 2 ? 10 : 5;
    const turned = ((nose / (wheel / 2)) * spokes) / (Math.PI * 2);
    const turn = Math.floor((turned - Math.floor(turned)) * TURNS) + (palette.night ? TURNS : 0);
    for (const hub of hubs) {
      const x = left + Math.round(hub - wheel / 2);
      const from = [turn * wheel, top + height, wheel, wheel] as const;
      pen.drawImage(garage.sheet, ...from, x, street.lane - wheel, wheel, wheel);
    }

    const light = this.lights.get(car);
    if (!light) {
      this.drawGlints(car, left, floor);
      return;
    }
    const air = [left - light.reach, floor - 20] as const;
    pen.drawImage(light.air, ...air);
    if (stopping) pen.drawImage(light.brakeAir, ...air);
    if (blinking) pen.drawImage(light.blinkAir, ...air);
  }

  /** The sun runs over the paint as the car passes. */
  private drawGlints(car: Car, left: number, floor: number): void {
    for (const [i, [x, y]] of car.glint.entries()) {
      const at = left + x;
      const near = 1 - Math.abs(((at + i * 90) % 210) - 105) / 26;
      if (near <= 0) continue;
      const arm = Math.round(near * (this.street.small ? 3 : 5));
      box(this.pen, "#ffffff", at - arm, floor + y, arm * 2 + 1, 1);
      box(this.pen, "#ffffff", at, floor + y - arm, 1, arm * 2 + 1);
      if (arm > 2) box(this.pen, "#ffffff", at - 1, floor + y - 1, 3, 3);
    }
  }
}
