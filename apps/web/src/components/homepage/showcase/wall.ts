import {
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Path,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { StickerPass } from "./composite";
import { CUBES } from "./cubes";
import type { Arrangement, Cube, CubeName } from "./cubes";
import { FONT, Outline, drawn, plate, roundedRect } from "./geometry";
import type { Cast } from "./items/cast";
import { Painter, castShadows, ink, makeCoat, shadeOf } from "./toon";
import type { Coat } from "./toon";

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
};

const ease = (from: number, to: number, seconds: number, rate: number) =>
  to + (from - to) * Math.exp(-rate * seconds);

/** The little plate under a cube that says what is in it. */
function nameTag(frame: Painter, name: string): Mesh {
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
  const geometry = plate(outline, 0.03, 0.006);
  const at = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / width + 0.5, at.getY(i) / tall + 0.5);
  const map = drawn(Math.round(wide) * 2, px * 2, (pen) => {
    pen.scale(2, 2);
    pen.fillStyle = "#16181d";
    pen.fillRect(0, 0, wide, px);
    pen.fillStyle = "#ffffff";
    pen.font = font;
    pen.fillText(name, 28, 68);
  });
  const tag = new Mesh(geometry, frame.material("#16181d", { map, flat: true, night: "#16181d" }));
  tag.userData.width = width;
  return tag;
}

export class ShowcaseWall {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(17, 1, 1, 60);
  private readonly rig = new Group();
  private readonly booths: Booth[] = [];
  private readonly renderer: WebGLRenderer;
  private readonly pass: StickerPass;
  private readonly dark = { value: 0 };
  private readonly raycaster = new Raycaster();
  private readonly hits: Mesh[] = [];
  private readonly pointer = new Vector2(0, 0);
  private readonly lean = new Vector2(0, 0);
  private readonly home = new Vector2(0, 0);
  private arrival = 0;
  /** How far out the page's scroll asks the wall to be, and how far it has got. */
  private going = 0;
  private gone = 0;
  /** It has swung all the way out and the canvas is clear. */
  private empty = false;
  private focus: string | null = null;
  private readonly plan: Arrangement;
  private readonly cast: Cast;
  still = false;

  constructor(canvas: HTMLCanvasElement, plan: Arrangement, cast: Cast) {
    this.cast = cast;
    this.plan = plan;
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    this.pass = new StickerPass(this.dark);
    this.scene.add(this.rig);
    this.build();
  }

  setDark(dark: boolean): void {
    this.dark.value = dark ? 1 : 0;
  }

  private build(): void {
    const width = this.plan.cols * STEP + BAR;
    const height = this.plan.rows * STEP + BAR;
    const frameCoat = makeCoat(this.dark);
    const frame = new Painter(frameCoat, 1);
    const front = new Outline();
    roundedRect(front, -width / 2, -height / 2, width, height, 0.16);
    const x0 = -width / 2 + BAR;
    const y0 = height / 2 - BAR;
    const placed = CUBES.flatMap((cube: Cube & { readonly name: CubeName }) => {
      const place = this.plan.places[cube.name];
      return place === undefined ? [] : [{ cube, col: place[0], row: place[1] }];
    });
    for (const { cube, col, row } of placed) {
      const w = cube.wide * STEP - BAR;
      const h = cube.tall * STEP - BAR;
      const hole = new Path();
      roundedRect(hole, x0 + col * STEP, y0 - row * STEP - h, w, h, 0.07);
      front.holes.push(hole);
    }
    const lattice = new Mesh(
      plate(front, 0.1, 0.018),
      frame.material("#ffffff", { shade: "#e3e6f1", night: "#26262a" }),
    );
    this.rig.add(lattice);
    const shell = new Outline();
    roundedRect(
      shell,
      -width / 2 + 0.012,
      -height / 2 + 0.012,
      width - 0.024,
      height - 0.024,
      0.15,
    );
    const rim = new Path();
    roundedRect(rim, -width / 2 + 0.05, -height / 2 + 0.05, width - 0.1, height - 0.1, 0.12);
    shell.holes.push(rim);
    const body = new Mesh(
      plate(shell, DEPTH, 0),
      frame.material("#f1f2f8", { shade: "#dfe2ee", night: "#1b1b1e" }),
    );
    body.position.z = -DEPTH / 2 - 0.045;
    this.rig.add(body);

    placed.forEach(({ cube, col, row }, i) => {
      const w = cube.wide * STEP - BAR;
      const h = cube.tall * STEP - BAR;
      const root = new Group();
      root.position.set(x0 + col * STEP + w / 2, y0 - row * STEP - h, -DEPTH / 2);
      this.rig.add(root);
      const coat = makeCoat(this.dark);
      coat.span.value.set(0, h, 0, 0);
      const inside = new Painter(coat, 1);
      const back = ink(cube.back);
      const half = DEPTH / 2;
      // Runs a little under the frame, so the frame's own edge is what shows.
      const out = w / 2 + 0.014;

      const flat = (hexColor: string, part: Mesh, glare = 0) => {
        part.material = inside.material(hexColor, { flat: true, bothSides: true, glare });
        root.add(part);
        return part;
      };
      const tone = (k: number) => `#${shadeOf(back, k).getHexString("")}`;
      const lighter = `#${back.clone().lerp(ink("#ffffff"), 0.22).getHexString("")}`;
      const wall = flat(
        cube.back,
        new Mesh(new PlaneGeometry(out * 2, h + 0.028)),
        0.35 + i * 0.37,
      );
      wall.position.set(0, h / 2, -half);
      const side = new PlaneGeometry(DEPTH, h + 0.028);
      const right = flat(tone(0.86), new Mesh(side), 0.35 + i * 0.37);
      right.rotation.y = -Math.PI / 2;
      right.position.set(out, h / 2, 0);
      const left = flat(tone(0.72), new Mesh(side));
      left.rotation.y = -Math.PI / 2;
      left.position.set(-out, h / 2, 0);
      const level = new PlaneGeometry(out * 2, DEPTH);
      const floor = flat(lighter, new Mesh(level));
      floor.rotation.x = Math.PI / 2;
      floor.position.y = -0.014;

      const top = flat(tone(0.64), new Mesh(level));
      top.rotation.x = Math.PI / 2;
      top.position.set(0, h + 0.014, 0);

      const paint = new Painter(coat, i + 2, 1.1);
      const item = cube.make(paint, this.cast);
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

      const tag = nameTag(frame, cube.name);
      const size = this.plan.tagSize ?? 1;
      tag.scale.setScalar(size);
      const inset = w / 2 - (tag.userData.width * size) / 2 - 0.03;
      tag.position.set(
        this.plan.tagsRight?.includes(cube.name) === true ? inset : -inset,
        -BAR / 2,
        DEPTH / 2 + 0.06,
      );
      root.add(tag);

      const hit = new Mesh(new BoxGeometry(w, h, DEPTH), new MeshBasicMaterial({ visible: false }));
      hit.position.set(0, h / 2, 0);
      hit.name = cube.name;
      root.add(hit);
      this.hits.push(hit);

      this.booths.push({
        cube,
        root,
        item: stand,
        coat,
        paint: 0,
        goal: 0,
        spin: 0,
        lift: 0,
      });
    });
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.pass.resize(
      Math.round(width * ratio),
      Math.round(height * ratio),
      (this.plan.view === "strip" ? 2.8 : 4.6) * ratio,
      (this.plan.view === "strip" ? 0.6 : 0.75) * ratio,
    );
    this.camera.aspect = width / height;
    const { cols, rows, view } = this.plan;
    const shelf = view === "shelf";
    // The whole shelf fits a wide window. The wall always runs off the top and the bottom.
    const talls = {
      wall: Math.min(4.1, 4.3 / this.camera.aspect),
      shelf: Math.max(
        rows * STEP + 0.62,
        Math.min(3.2, ((cols + 0.62) * STEP) / this.camera.aspect),
      ),
      strip: STRIP_TALL,
    };
    const tall = talls[view];
    const across = tall * this.camera.aspect;
    this.camera.position.set(0, 0, tall / 2 / Math.tan((this.camera.fov * Math.PI) / 360));
    this.camera.updateProjectionMatrix();
    if (view === "strip") return;
    const wide = cols * STEP;
    this.home.set(
      shelf
        ? Math.min(0, across / 2 - wide / 2 - 0.32)
        : Math.max(0.42 - across / 2 + wide / 2, across / 2 - wide / 2 + 0.32),
      shelf ? 0.02 : -0.1,
    );
  }

  point(x: number, y: number): void {
    this.pointer.set(x, y);
  }

  cubeAt(x: number, y: number): CubeName | null {
    this.raycaster.setFromCamera(new Vector2(x, y), this.camera);
    const [hit] = this.raycaster.intersectObjects(this.hits, false);
    return this.booths.find(({ cube }) => cube.name === hit?.object.name)?.cube.name ?? null;
  }

  look(name: string | null): void {
    this.focus = name;
  }

  /** Swings the wall out to the right, from 0 to 1. */
  leave(part: number): void {
    this.going = Math.min(1, Math.max(0, part));
    this.renderer.domElement.style.pointerEvents = this.going > 0.4 ? "none" : "";
  }

  /** How far out the wall has swung by now, from 0 to 1. */
  get out(): number {
    return this.gone;
  }

  /** An item hops when something is added to its part of the app. */
  hop(name: CubeName): void {
    const booth = this.booths.find(({ cube }) => cube.name === name);
    if (booth) booth.lift = 1;
  }

  paintAll(): void {
    this.arrival = 1;
    for (const booth of this.booths) booth.paint = booth.cube.prototype === true ? 0 : 1;
  }

  frame(seconds: number, moment: number): void {
    this.lean.x = ease(this.lean.x, this.pointer.x, seconds, 5);
    this.lean.y = ease(this.lean.y, this.pointer.y, seconds, 5);
    this.gone = this.still ? this.going : ease(this.gone, this.going, seconds, 5);
    if (Math.abs(this.gone - this.going) < 0.002) this.gone = this.going;
    if (this.gone === 1 && this.empty) return;
    this.empty = this.gone === 1;
    this.arrival = this.still ? 1 : ease(this.arrival, 1, seconds, 3.2);
    const away = 1 - this.arrival;
    this.rig.rotation.order = "ZXY";
    if (this.plan.view === "strip") {
      this.rig.rotation.set(0.1, 0, 0);
    } else if (this.plan.view === "shelf") {
      this.rig.position.set(this.home.x, this.home.y, 0);
      this.rig.rotation.set(0.2 - this.lean.y * 0.02, this.lean.x * 0.07, 0);
    } else {
      const out = this.gone ** 1.5;
      this.rig.position.set(
        this.home.x + away * 0.5 + out * 5.6,
        this.home.y - away * 0.9 + out * 0.5,
        0,
      );
      this.rig.rotation.set(
        0.26 - this.lean.y * 0.035,
        0.42 + this.lean.x * 0.06 + away * 0.3 + out * 0.5,
        0.1 + away * 0.08,
      );
    }
    this.rig.updateMatrixWorld(true);
    for (const [i, booth] of this.booths.entries()) {
      const lit = this.focus === null || this.focus === booth.cube.name;
      const proto = booth.cube.prototype === true && this.focus !== booth.cube.name;
      const turn = this.plan.view === "shelf" ? 0.2 + i * 0.05 : 0.9 + i * 0.13;
      const goal = lit && !proto && moment > turn ? 1 : 0;
      booth.paint = this.still
        ? goal
        : ease(booth.paint, goal, seconds, goal > booth.paint ? 5 : 9);
      if (Math.abs(booth.paint - goal) < 0.004) booth.paint = goal;
      booth.coat.paint.value = booth.paint;
      const on = this.focus === booth.cube.name;
      booth.spin = ease(booth.spin, on ? 1 : 0, seconds, 6);
      // A strip is looked at from its middle and slid by the page, so its items turn to the reader.
      const facing =
        this.plan.view === "strip" ? Math.atan2(-booth.root.position.x, this.camera.position.z) : 0;
      booth.item.rotation.y =
        facing +
        Math.sin(moment * 0.7 + i * 1.7) * 0.07 +
        booth.spin * Math.sin(moment * 2.2) * 0.42;
      booth.lift = Math.max(0, booth.lift - seconds * 1.7);
      const hop = Math.abs(Math.sin(booth.lift * Math.PI * 2)) * 0.13 * booth.lift;
      booth.item.position.set(0, hop, 0.02 + booth.spin * 0.16);
      booth.item.updateMatrixWorld(true);
      booth.coat.inverse.value.copy(new Matrix4().copy(booth.root.matrixWorld).invert());
    }
    this.pass.render(this.renderer, this.scene, this.camera);
  }

  /** Where a cube's middle stands on the canvas, from 0 to 1. */
  spot(name: string): readonly [number, number] {
    const booth = this.booths.find(({ cube }) => cube.name === name);
    if (!booth) return [0.5, 0.5];
    const at = new Vector3(0, (booth.cube.tall * STEP) / 2, 0)
      .applyMatrix4(booth.root.matrixWorld)
      .project(this.camera);
    return [(at.x + 1) / 2, (1 - at.y) / 2];
  }

  dispose(): void {
    this.pass.dispose();
    this.renderer.dispose();
  }
}
