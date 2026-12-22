import { crowdAt, weave } from "./crowd";
import type { Walker } from "./crowd";
import { drawPerson } from "./people";
import type { Step } from "./people";
import { FOOT, SPRITE_HEIGHT, SPRITE_WIDTH } from "./sprite";
import type { Sprite, Theme } from "./sprite";
import { paintRoad } from "./road";
import { SUN } from "./street";
import type { Street } from "./street";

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

/** Art pixels walked in one of the four walking frames. */
const STEP = 3.6;

/** How tall the app window stands, in art pixels. */
const BUILDING = 44;

export class Stage {
  private readonly layers: Layers;
  private readonly drawings = new Map<string, Drawn>();
  private street: Street | undefined;
  private starts: readonly number[] = [];
  private seconds = 0;
  private theme: Theme;
  private shade: CanvasRenderingContext2D | null = null;
  private people: CanvasRenderingContext2D | null = null;

  constructor(layers: Layers, theme: Theme) {
    this.layers = layers;
    this.theme = theme;
  }

  setStreet(street: Street): void {
    this.street = street;
    this.starts = weave(street);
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
    this.seconds += seconds;
    this.draw();
  }

  private draw(): void {
    const { street, shade, people } = this;
    if (!street || !shade || !people) return;
    const { scale } = street;
    shade.clearRect(0, 0, street.width, street.height);
    people.clearRect(0, 0, street.width, street.height);
    drawBuildingShadow(shade, street);
    for (const walker of crowdAt(street, this.starts, this.seconds)) {
      const { body, shadow } = this.drawingOf(walker);
      const x = Math.round(walker.x);
      const y = Math.round(walker.y);
      const left = x - (walker.right ? FOOT.x : SPRITE_WIDTH - FOOT.x) * scale;
      shade.drawImage(shadow, left, y - scale, SHADOW_WIDTH * scale, SHADOW_HEIGHT * scale);
      const top = y - FOOT.y * scale;
      people.drawImage(body, left, top, SPRITE_WIDTH * scale, SPRITE_HEIGHT * scale);
    }
  }

  private drawingOf({ look, thing, facing, right, walked }: Walker): Drawn {
    const step = WALK[Math.floor(walked / STEP) % WALK.length] ?? 0;
    const key = `${look} ${thing} ${facing} ${step} ${right}`;
    const known = this.drawings.get(key);
    if (known) return known;
    const sprite = drawPerson(look, thing, facing, step, this.theme);
    const body = right ? sprite.data : mirrored(sprite);
    const drawn = {
      body: canvasOf(SPRITE_WIDTH, SPRITE_HEIGHT, body),
      shadow: canvasOf(SHADOW_WIDTH, SHADOW_HEIGHT, shadowOf(body)),
    };
    this.drawings.set(key, drawn);
    return drawn;
  }
}

/** Slides the window's footprint away from the sun, one art pixel of road at a time. */
function drawBuildingShadow(shade: CanvasRenderingContext2D, { building, scale }: Street): void {
  const inset = 6 * scale;
  for (let down = 0; down <= BUILDING * SUN.y; down++) {
    shade.fillRect(
      building.left + inset + Math.round((down / SUN.y) * SUN.x) * scale,
      building.top + inset + down * scale,
      building.right - building.left - inset * 2,
      building.bottom - building.top - inset * 2,
    );
  }
}
