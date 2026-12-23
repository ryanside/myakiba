import { STICKER, StickerPass } from "./composite";
import { CUBES } from "./cubes";
import type { Arrangement, Cube, CubeName } from "./cubes";
import { FONT, drawn, roundedRect } from "./geometry";
import { breathe } from "./gl/breathe";
import { ink, mixed, shadeOf, written } from "./gl/color";
import { Outline } from "./gl/outline";
import { pictured, plate } from "./gl/plates";
import { Renderer } from "./gl/renderer";
import { Camera } from "./gl/camera";
import { Scene } from "./gl/scene";
import type { Coat } from "./gl/scene";
import { plane } from "./gl/solids";
import type { Solid } from "./gl/solids";
import { minus, placed, undo } from "./gl/space";
import { Group } from "./gl/group";
import type { Cast } from "./items/cast";
import { MAKERS } from "./items/makers";
import { Painter, SHADERS, castShadows, makeCoat } from "./toon";

/** How far apart two cubes stand, and how thick the white frame between them is. */
const BAR = 0.11;
const DEPTH = 0.72;
const STEP = 1 + BAR;

/** How much of the scene a strip's canvas is high. home.css sizes the canvas to match. */
const STRIP_TALL = 2.56;

type Booth = {
  readonly cube: Cube & { readonly name: CubeName };
  readonly root: Group;
  readonly item: Group;
  readonly coat: Coat;
  paint: number;
  goal: number;
  spin: number;
  lift: number;
  /** When its item lands in a wall, in seconds after the wall is there. */
  readonly lands: number;
};

/** How far an item is out of its floor, a little past its size before it settles. */
function risen(seconds: number): number {
  const left = 1 - Math.min(1, Math.max(0, seconds / 0.5));
  return 1 - left ** 3 * (1 - 2.2 * (1 - left));
}

const ease = (from: number, to: number, seconds: number, rate: number) =>
  to + (from - to) * Math.exp(-rate * seconds);

/** The little plate under a cube that says what is in it. */
function nameTag(frame: Painter, name: string) {
  const tall = 0.088;
  const px = 96;
  const font = `600 58px ${FONT}`;
  let wide = 0;
  drawn(4, 4, (pen) => {
    pen.font = font;
    wide = pen.measureText(name).width + 56;
  });
  const width = (wide / px) * tall;
  const outline = new Outline();
  roundedRect(outline, -width / 2, -tall / 2, width, tall, tall * 0.32);
  const label = pictured(plate(outline, 0.03, 0.006), width, tall);
  const map = drawn(Math.round(wide) * 2, px * 2, (pen) => {
    pen.scale(2, 2);
    pen.fillStyle = "#16181d";
    pen.fillRect(0, 0, wide, px);
    pen.fillStyle = "#ffffff";
    pen.font = font;
    pen.fillText(name, 28, 68);
  });
  return { width, tag: frame.mesh(label, "#16181d", { map, flat: true, night: "#16181d" }) };
}

export class ShowcaseWall {
  private readonly camera = new Camera(17);
  private readonly rig = new Group();
  private readonly scene = new Scene(this.rig);
  private readonly booths: Booth[] = [];
  private readonly renderer: Renderer;
  private readonly pass: StickerPass;
  private readonly dark = { value: 0 };
  private readonly pointer = { x: 0, y: 0 };
  private readonly lean = { x: 0, y: 0 };
  private readonly home = { x: 0, y: 0 };
  /** How far out the page's scroll asks the wall to be, and how far it has got. */
  private going = 0;
  private gone = 0;
  /** It has swung all the way out and the canvas is clear. */
  private empty = false;
  private focus: string | null = null;
  private readonly plan: Arrangement;
  private readonly cast: Cast;
  still = false;

  private constructor(canvas: HTMLCanvasElement, plan: Arrangement, cast: Cast) {
    this.cast = cast;
    this.plan = plan;
    this.renderer = new Renderer(canvas, "high-performance");
    this.pass = new StickerPass(this.renderer, this.dark);
    this.rig.leansLast = true;
  }

  /** Builds a wall piece by piece, so the page keeps answering, and hands it over once it is whole. */
  static async open(
    canvas: HTMLCanvasElement,
    plan: Arrangement,
    cast: Cast,
  ): Promise<ShowcaseWall> {
    const wall = new ShowcaseWall(canvas, plan, cast);
    wall.renderer.make([...SHADERS, STICKER]);
    await breathe();
    await wall.build();
    await wall.scene.preload(wall.renderer);
    await wall.renderer.ready();
    return wall;
  }

  setDark(dark: boolean): void {
    this.dark.value = dark ? 1 : 0;
  }

  private async build(): Promise<void> {
    const width = this.plan.cols * STEP + BAR;
    const height = this.plan.rows * STEP + BAR;
    const frameCoat = makeCoat(this.dark);
    const frame = new Painter(frameCoat, 1);
    const front = new Outline();
    roundedRect(front, -width / 2, -height / 2, width, height, 0.16);
    const x0 = -width / 2 + BAR;
    const y0 = height / 2 - BAR;
    const standing = CUBES.flatMap((cube: Cube & { readonly name: CubeName }) => {
      const place = this.plan.places[cube.name];
      return place === undefined ? [] : [{ cube, col: place[0], row: place[1] }];
    });
    for (const { cube, col, row } of standing) {
      const w = cube.wide * STEP - BAR;
      const h = cube.tall * STEP - BAR;
      const hole = new Outline();
      roundedRect(hole, x0 + col * STEP, y0 - row * STEP - h, w, h, 0.07);
      front.holes.push(hole);
    }
    this.rig.add(
      frame.mesh(plate(front, 0.1, 0.018), "#ffffff", { shade: "#e3e6f1", night: "#26262a" }),
    );
    await breathe();
    const shell = new Outline();
    roundedRect(
      shell,
      -width / 2 + 0.012,
      -height / 2 + 0.012,
      width - 0.024,
      height - 0.024,
      0.15,
    );
    const rim = new Outline();
    roundedRect(rim, -width / 2 + 0.05, -height / 2 + 0.05, width - 0.1, height - 0.1, 0.12);
    shell.holes.push(rim);
    const body = frame.mesh(plate(shell, DEPTH, 0), "#f1f2f8", {
      shade: "#dfe2ee",
      night: "#1b1b1e",
    });
    body.position.z = -DEPTH / 2 - 0.045;
    this.rig.add(body);

    for (const [i, { cube, col, row }] of standing.entries()) {
      await breathe();
      const w = cube.wide * STEP - BAR;
      const h = cube.tall * STEP - BAR;
      const root = new Group();
      root.position.set(x0 + col * STEP + w / 2, y0 - row * STEP - h, -DEPTH / 2);
      this.rig.add(root);
      const coat = makeCoat(this.dark, h);
      const inside = new Painter(coat, 1);
      const back = ink(cube.back);
      const half = DEPTH / 2;
      // Runs a little under the frame, so the frame's own edge is what shows.
      const out = w / 2 + 0.014;

      const flat = (hexColor: string, solid: Solid, glare = 0) => {
        const part = inside.mesh(solid, hexColor, { flat: true, bothSides: true, glare });
        root.add(part);
        return part;
      };
      const tone = (k: number) => written(shadeOf(back, k));
      const lighter = written(mixed(back, ink("#ffffff"), 0.22));
      const wall = flat(cube.back, plane(out * 2, h + 0.028), 0.35 + i * 0.37);
      wall.position.set(0, h / 2, -half);
      const side = plane(DEPTH, h + 0.028);
      const right = flat(tone(0.86), side, 0.35 + i * 0.37);
      right.rotation.y = -Math.PI / 2;
      right.position.set(out, h / 2, 0);
      const left = flat(tone(0.72), side);
      left.rotation.y = -Math.PI / 2;
      left.position.set(-out, h / 2, 0);
      const level = plane(out * 2, DEPTH);
      const floor = flat(lighter, level);
      floor.rotation.x = Math.PI / 2;
      floor.position.y = -0.014;

      const top = flat(tone(0.64), level);
      top.rotation.x = Math.PI / 2;
      top.position.set(0, h + 0.014, 0);

      const paint = new Painter(coat, i + 2, 1.1);
      const item = MAKERS[cube.name](paint, this.cast);
      item.scale.setScalar(cube.scale);
      const stand = new Group();
      stand.position.z = 0.02;
      stand.add(item);
      root.add(stand);
      castShadows(item, coat, {
        back: -half,
        halfWidth: out,
        height: h,
        front: half - 0.05,
        floor: shadeOf(ink(lighter), 0.76),
        wall: shadeOf(back, 0.74),
      });

      const { tag, width: tagWidth } = nameTag(frame, cube.name);
      const size = this.plan.tagSize ?? 1;
      tag.scale.setScalar(size);
      const inset = w / 2 - (tagWidth * size) / 2 - 0.03;
      tag.position.set(
        this.plan.tagsRight?.includes(cube.name) === true ? inset : -inset,
        -BAR / 2,
        DEPTH / 2 + 0.06,
      );
      root.add(tag);

      this.booths.push({
        cube,
        root,
        item: stand,
        coat,
        paint: 0,
        goal: 0,
        spin: 0,
        lift: 0,
        lands: (col + row) * 0.08,
      });
    }
    this.scene.gather();
  }

  resize(width: number, height: number, ratio: number): void {
    const { canvas } = this.renderer;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    this.pass.resize(
      Math.round(width * ratio),
      Math.round(height * ratio),
      (this.plan.view === "strip" ? 2.8 : 4.6) * ratio,
      (this.plan.view === "strip" ? 0.6 : 0.75) * ratio,
    );
    const aspect = width / height;
    const { cols, rows, view } = this.plan;
    const shelf = view === "shelf";
    // The whole shelf fits a wide window. The wall always runs off the top and the bottom.
    const talls = {
      wall: Math.min(4.1, 4.3 / aspect),
      shelf: Math.max(rows * STEP + 0.62, Math.min(3.2, ((cols + 0.62) * STEP) / aspect)),
      strip: STRIP_TALL,
    };
    const tall = talls[view];
    const across = tall * aspect;
    this.camera.see(tall, aspect);
    if (view === "strip") return;
    const wide = cols * STEP;
    this.home.x = shelf
      ? Math.min(0, across / 2 - wide / 2 - 0.32)
      : Math.max(0.42 - across / 2 + wide / 2, across / 2 - wide / 2 + 0.32);
    this.home.y = shelf ? 0.02 : -0.1;
  }

  point(x: number, y: number): void {
    this.pointer.x = x;
    this.pointer.y = y;
  }

  cubeAt(x: number, y: number): CubeName | null {
    const { z, wide, tall } = this.camera;
    let found: CubeName | null = null;
    let nearest = Infinity;
    for (const { cube, coat } of this.booths) {
      // The line of sight, as the cube sees it.
      const from = placed(coat.inverse, [0, 0, z]);
      const way = minus(placed(coat.inverse, [x * wide, y * tall, z - 1]), from);
      const half = (cube.wide * STEP - BAR) / 2;
      const low = [-half, 0, -DEPTH / 2] as const;
      const high = [half, cube.tall * STEP - BAR, DEPTH / 2] as const;
      let enter = 0;
      let exit = nearest;
      for (const side of [0, 1, 2] as const) {
        const a = (low[side] - from[side]) / way[side];
        const b = (high[side] - from[side]) / way[side];
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
      if (enter > exit) continue;
      nearest = enter;
      found = cube.name;
    }
    return found;
  }

  look(name: string | null): void {
    this.focus = name;
  }

  /** Swings the wall out to the right, from 0 to 1. */
  leave(part: number): void {
    this.going = Math.min(1, Math.max(0, part));
    this.renderer.canvas.style.pointerEvents = this.going > 0.4 ? "none" : "";
  }

  /** An item hops when something is added to its part of the app. */
  hop(name: CubeName): void {
    const booth = this.booths.find(({ cube }) => cube.name === name);
    if (booth) booth.lift = 1;
  }

  frame(seconds: number, moment: number): void {
    this.lean.x = ease(this.lean.x, this.pointer.x, seconds, 5);
    this.lean.y = ease(this.lean.y, this.pointer.y, seconds, 5);
    this.gone = this.still ? this.going : ease(this.gone, this.going, seconds, 5);
    if (Math.abs(this.gone - this.going) < 0.002) this.gone = this.going;
    if (this.gone === 1 && this.empty) return;
    this.empty = this.gone === 1;
    if (this.plan.view === "strip") {
      this.rig.rotation.set(0.1, 0, 0);
    } else if (this.plan.view === "shelf") {
      this.rig.position.set(this.home.x, this.home.y, 0);
      this.rig.rotation.set(0.2 - this.lean.y * 0.02, this.lean.x * 0.07, 0);
    } else {
      const out = this.gone ** 1.5;
      this.rig.position.set(this.home.x + out * 5.6, this.home.y + out * 0.5, 0);
      this.rig.rotation.set(0.26 - this.lean.y * 0.035, 0.42 + this.lean.x * 0.06 + out * 0.5, 0.1);
    }
    for (const [i, booth] of this.booths.entries()) {
      const lit = this.focus === null || this.focus === booth.cube.name;
      const proto = booth.cube.prototype === true && this.focus !== booth.cube.name;
      const wall = this.plan.view === "wall";
      const turn = wall ? booth.lands + 0.6 : 0.2 + i * 0.05;
      const size = this.still || !wall ? 1 : risen(moment - booth.lands);
      booth.item.visible = size > 0.2;
      if (booth.item.visible) booth.item.scale.setScalar(size);
      const goal = lit && !proto && moment > turn ? 1 : 0;
      booth.paint = this.still
        ? goal
        : ease(booth.paint, goal, seconds, goal > booth.paint ? 5 : 9);
      if (Math.abs(booth.paint - goal) < 0.004) booth.paint = goal;
      booth.coat.paint = booth.paint;
      const on = this.focus === booth.cube.name;
      booth.spin = ease(booth.spin, on ? 1 : 0, seconds, 6);
      // A strip is looked at from its middle and slid by the page, so its items turn to the reader.
      const facing =
        this.plan.view === "strip" ? Math.atan2(-booth.root.position.x, this.camera.z) : 0;
      booth.item.rotation.y =
        facing +
        Math.sin(moment * 0.7 + i * 1.7) * 0.07 +
        booth.spin * Math.sin(moment * 2.2) * 0.42;
      booth.lift = Math.max(0, booth.lift - seconds * 1.7);
      const hop = Math.abs(Math.sin(booth.lift * Math.PI * 2)) * 0.13 * booth.lift;
      booth.item.position.set(0, hop, 0.02 + booth.spin * 0.16);
    }
    this.rig.place();
    for (const { coat, root } of this.booths) coat.inverse = undo(root.world);
    this.pass.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
