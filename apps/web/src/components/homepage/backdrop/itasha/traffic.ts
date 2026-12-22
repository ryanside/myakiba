import type { Car } from "./cars";
import type { Street } from "./layout";

export type Driver = {
  readonly car: Car;
  /** Where the car's nose is. */
  nose: number;
  speed: number;
  braking: boolean;
  /** Seconds left of the answer to a visitor. */
  hail: number;
};

/** How far one full turn of the hazards takes, and how many a driver gives as thanks. */
const BLINK = 0.8;
export const THANKS = BLINK * 2;

/** The light holds the cars this long, and lets people cross for all but its last second. */
const HOLD = 6.5;
const CLEAR = 1.3;

/** How many cars pass on green before the light turns again. */
const WAVED = 2;

export class Traffic {
  readonly drivers: Driver[] = [];
  private readonly street: Street;
  private readonly cars: readonly Car[];
  private readonly pace: number;
  private readonly gap: number;
  private turn = 0;
  private seconds = 0;
  private held: number | undefined;
  private waved = WAVED;

  constructor(street: Street, cars: readonly Car[]) {
    this.street = street;
    this.cars = cars;
    this.pace = 92 * street.scale;
    this.gap = Math.max(250 * street.scale, street.width * 0.26);
    const whole = (cars[0]?.nose ?? 0) + 12 * street.scale;
    this.send(Math.min(street.stop, Math.max(whole, street.stop - 130 * street.scale)));
    while (this.tail() > 0) this.send(this.tail() - this.gap);
  }

  /** The walking man is green. */
  get crossing(): boolean {
    return this.held !== undefined && this.held > CLEAR && this.held < HOLD - 0.7;
  }

  blinks(driver: Driver): boolean {
    if (driver.hail > 0) return driver.hail % BLINK > BLINK / 2;
    return driver.speed === 0 && this.seconds % BLINK > BLINK / 2;
  }

  tick(seconds: number): void {
    this.seconds += seconds;
    if (this.held !== undefined) {
      this.held -= seconds;
      if (this.held <= 0) this.held = undefined;
    }
    const { stop, width, scale } = this.street;
    let ahead = Number.POSITIVE_INFINITY;
    for (const driver of this.drivers) {
      const { car } = driver;
      const before = driver.nose <= stop + 1;
      if (
        before &&
        this.held === undefined &&
        this.waved >= WAVED &&
        stop - driver.nose < 150 * scale
      ) {
        this.held = HOLD;
        this.waved = 0;
      }
      const limit = Math.min(ahead, before && this.held !== undefined ? stop : ahead);
      this.drive(driver, limit - driver.nose, seconds);
      if (before && driver.nose > stop + 1) this.waved += 1;
      driver.hail = Math.max(0, driver.hail - seconds);
      ahead = driver.nose - car.nose - 60 * scale;
    }
    const first = this.drivers[0];
    if (first && first.nose - first.car.nose > width + 160 * scale) this.drivers.shift();
    if (this.tail() > 0) this.send(Math.min(0, this.tail() - this.gap));
  }

  private drive(driver: Driver, room: number, seconds: number): void {
    const ease = this.pace * 0.55;
    const safe = Math.sqrt(2 * ease * Math.max(0, room));
    const want = Math.min(this.pace, safe);
    driver.braking = want < this.pace * 0.94 && want <= driver.speed + 0.5;
    driver.speed = want < driver.speed ? want : Math.min(want, driver.speed + ease * seconds);
    if (room < 0.6) driver.speed = 0;
    driver.nose += driver.speed * seconds;
  }

  private send(nose: number): void {
    const car = this.cars[this.turn % this.cars.length];
    if (!car) return;
    this.turn += 1;
    this.drivers.push({ car, nose, speed: this.pace, braking: false, hail: 0 });
  }

  /** Where the last car ends. */
  private tail(): number {
    const last = this.drivers.at(-1);
    return last ? last.nose - last.car.nose : 0;
  }
}
