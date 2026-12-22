import { FALL, advance, gather, give } from "./crowd";
import type { Crowd, Walker } from "./crowd";
import { drawPerson, drawThing } from "./people";
import type { Step } from "./people";
import { FOOT, SPRITE_HEIGHT, SPRITE_WIDTH } from "./sprite";
import type { Sprite, Theme } from "./sprite";
import { paintRoad } from "./road";
import { SUN, toScreen } from "./street";
import type { Street } from "./street";
import { THINGS } from "./things";
import type { ThingName } from "./things";

export type Layers = {
  readonly road: HTMLCanvasElement;
  readonly shade: HTMLCanvasElement;
  readonly people: HTMLCanvasElement;
};

type Drawn = { readonly body: HTMLCanvasElement; readonly shadow: HTMLCanvasElement };

const WALK = [0, 1, 2, 3] as const satisfies readonly Step[];

const SHADOW_WIDTH = SPRITE_WIDTH + Math.ceil(SPRITE_HEIGHT * SUN.x);
const SHADOW_HEIGHT = Math.ceil(SPRITE_HEIGHT * SUN.y);

function canvasOf(width: number, height: number, data: Uint8ClampedArray<ArrayBuffer>) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

function mirrored(sprite: Sprite): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(sprite.data.length);
  for (let y = 0; y < SPRITE_HEIGHT; y++) {
    for (let x = 0; x < SPRITE_WIDTH; x++) {
      const from = (y * SPRITE_WIDTH + SPRITE_WIDTH - 1 - x) * 4;
      out.set(sprite.data.subarray(from, from + 4), (y * SPRITE_WIDTH + x) * 4);
    }
  }
  return out;
}

/** Lays the drawing's outline on the road, away from the sun. */
function shadowOf(body: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(SHADOW_WIDTH * SHADOW_HEIGHT * 4);
  for (let y = 0; y < SHADOW_HEIGHT; y++) {
    const tall = y / SUN.y;
    const row = Math.round(FOOT.y - 1 - tall);
    if (row < 0) break;
    for (let x = 0; x < SHADOW_WIDTH; x++) {
      const column = Math.round(x - tall * SUN.x);
      if (column < 0 || column >= SPRITE_WIDTH) continue;
      out[(y * SHADOW_WIDTH + x) * 4 + 3] = body[(row * SPRITE_WIDTH + column) * 4 + 3] ?? 0;
    }
  }
  return out;
}

function fit(canvas: HTMLCanvasElement, street: Street) {
  canvas.width = street.width;
  canvas.height = street.height;
  const context = canvas.getContext("2d");
  if (context) context.imageSmoothingEnabled = false;
  return context;
}

export class Stage {
  private readonly layers: Layers;
  private readonly closing: boolean;
  private readonly drawings = new Map<string, Drawn>();
  private street: Street | undefined;
  private crowd: Crowd | undefined;
  private theme: Theme;
  private shade: CanvasRenderingContext2D | null = null;
  private people: CanvasRenderingContext2D | null = null;

  constructor(layers: Layers, closing: boolean, theme: Theme) {
    this.layers = layers;
    this.closing = closing;
    this.theme = theme;
  }

  /** Lays the street out again. The same people stay on it unless its width changes. */
  setStreet(street: Street): void {
    if (this.street?.width !== street.width || !this.crowd) {
      this.crowd = gather(street, this.closing);
    }
    this.street = street;
    this.shade = fit(this.layers.shade, street);
    this.people = fit(this.layers.people, street);
    paintRoad(this.layers.road, street, this.theme);
    this.draw();
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.drawings.clear();
    if (this.street) paintRoad(this.layers.road, this.street, theme);
    this.draw();
  }

  tick(seconds: number): void {
    if (!this.crowd || !this.street) return;
    advance(this.crowd, this.street, seconds);
    this.draw();
  }

  give(figures: readonly string[]): void {
    if (this.crowd && this.street) give(this.crowd, this.street, figures);
  }

  private draw(): void {
    const { street, crowd, shade, people } = this;
    if (!street || !crowd || !shade || !people) return;
    const { scale } = street;
    shade.clearRect(0, 0, street.width, street.height);
    people.clearRect(0, 0, street.width, street.height);
    this.drawWindowShadow(shade, street);
    const seen = crowd.walkers
      .flatMap((walker) => {
        const route = street.routes[walker.route];
        if (!route || walker.wait > 0) return [];
        const { x, y } = toScreen(route, walker.u, walker.v);
        const right = route.alongX * walker.way >= 0;
        const facing = route.alongY * walker.way >= 0 ? "toward" : "away";
        return [{ walker, x: Math.round(x), y: Math.round(y), right, facing } as const];
      })
      .toSorted((a, b) => a.y - b.y);
    for (const { walker, x, y, right, facing } of seen) {
      const still = walker.rest > 0 || walker.gift !== undefined;
      const step = still ? 4 : (WALK[Math.floor(walker.stride) % WALK.length] ?? 0);
      const { body, shadow } = this.drawingOf(walker, facing, step, right);
      const foot = right ? FOOT.x : SPRITE_WIDTH - FOOT.x;
      const left = x - foot * scale;
      shade.drawImage(shadow, left, y - scale, SHADOW_WIDTH * scale, SHADOW_HEIGHT * scale);
      const top = y - FOOT.y * scale;
      people.drawImage(body, left, top, SPRITE_WIDTH * scale, SPRITE_HEIGHT * scale);
      if (walker.gift) this.drawGift(people, walker.gift, x, y, right, scale);
    }
  }

  private drawingOf(walker: Walker, facing: "toward" | "away", step: Step, right: boolean) {
    const key = `${walker.look} ${walker.thing ?? ""} ${facing} ${step} ${right}`;
    const known = this.drawings.get(key);
    if (known) return known;
    const sprite = drawPerson(walker.look, walker.thing, facing, step, this.theme);
    const body = right ? sprite.data : mirrored(sprite);
    const drawn = {
      body: canvasOf(SPRITE_WIDTH, SPRITE_HEIGHT, body),
      shadow: canvasOf(SHADOW_WIDTH, SHADOW_HEIGHT, shadowOf(body)),
    };
    this.drawings.set(key, drawn);
    return drawn;
  }

  /** The app window stands on the road like a building. */
  private drawWindowShadow(shade: CanvasRenderingContext2D, street: Street): void {
    const { window, scale } = street;
    if (!window) return;
    const tall = 26 * scale;
    const steps = Math.round((tall * SUN.y) / scale);
    const inset = 8 * scale;
    for (let i = 0; i <= steps; i++) {
      const y = i * scale;
      const x = Math.round(((y / SUN.y) * SUN.x) / scale) * scale;
      shade.fillRect(
        window.left + inset + x,
        window.top + inset + y,
        window.right - window.left - inset * 1.5,
        window.bottom - window.top - inset,
      );
    }
  }

  private drawGift(
    people: CanvasRenderingContext2D,
    gift: { readonly thing: ThingName; readonly age: number },
    x: number,
    y: number,
    right: boolean,
    scale: number,
  ): void {
    const hands = y - 12 * scale;
    if (gift.age < 0) return;
    if (gift.age < FALL) {
      const key = `thing ${gift.thing}`;
      let drawn = this.drawings.get(key);
      if (!drawn) {
        const body = canvasOf(SPRITE_WIDTH, SPRITE_HEIGHT, drawThing(gift.thing, this.theme).data);
        drawn = { body, shadow: body };
        this.drawings.set(key, drawn);
      }
      const left = gift.age / FALL;
      const lift = Math.round((1 - left * left) * 26) * scale;
      people.drawImage(
        drawn.body,
        x - (right ? 13 : 17) * scale,
        hands - lift - 16 * scale,
        SPRITE_WIDTH * scale,
        SPRITE_HEIGHT * scale,
      );
      return;
    }
    const since = (gift.age - FALL) / 0.45;
    if (since >= 1) return;
    people.fillStyle = THINGS[gift.thing].inks.r;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + 0.4;
      const far = (11 + since * 9) * scale;
      const size = since > 0.55 ? scale : scale * 2;
      people.fillRect(
        x + Math.round((Math.cos(angle) * far) / scale) * scale,
        hands + Math.round((Math.sin(angle) * far) / scale) * scale,
        size,
        size,
      );
    }
  }
}
