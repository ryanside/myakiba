import { PASSES, StickerPass, same } from "./composite";
import { CUBES } from "./cubes";
import type { CubeName } from "./cubes";
import { breathe } from "./gl/breathe";
import { ink } from "./gl/color";
import { Renderer } from "./gl/renderer";
import { Camera } from "./gl/camera";
import { Scene } from "./gl/scene";
import type { Coat } from "./gl/scene";
import { turned } from "./gl/solids";
import { ease, minus, undo } from "./gl/space";
import { Group } from "./gl/group";
import { reachOf } from "./gl/mesh";
import type { Cast } from "./items/cast";
import { MAKERS } from "./items/makers";
import { Painter, SHADERS, castShadows, makeCoat } from "./toon";

const ROOM = 1.5;

type Piece = {
  readonly name: CubeName;
  readonly turn: Group;
  readonly coat: Coat;
  near: number;
  age: number;
};

const FACING = 0.12;
const SWAY = 0.2;

export class Pedestal {
  private readonly renderer: Renderer;
  private readonly camera = new Camera(16);
  private readonly pass: StickerPass;
  private readonly dark = { value: 0 };
  private readonly table = new Group();
  private readonly scene = new Scene(this.table);
  private readonly pieces: Piece[] = [];
  private pointerX = 0;
  private readonly cast: Cast;
  private shown: CubeName | null = null;
  private progress = 0;
  private eased: readonly number[] = [];
  onlySways = false;
  still = false;

  private constructor(canvas: HTMLCanvasElement, cast: Cast) {
    this.cast = cast;
    this.renderer = new Renderer(canvas);
    this.pass = new StickerPass(this.renderer, this.dark);
    const frame = new Painter(makeCoat(this.dark), 1);
    const plate = frame.mesh(
      turned(
        [
          [0, -0.1],
          [0.78, -0.1],
          [0.82, -0.08],
          [0.82, -0.02],
          [0.8, 0],
          [0, 0],
        ],
        96,
      ),
      "#ffffff",
      { shade: "#dfe2ee", night: "#26262a" },
    );
    this.table.add(plate);
    this.table.rotation.x = 0.24;
    this.table.position.y = -0.62;
  }

  static async open(canvas: HTMLCanvasElement, cast: Cast, first: CubeName): Promise<Pedestal> {
    const pedestal = new Pedestal(canvas, cast);
    pedestal.renderer.make([...SHADERS, ...PASSES]);
    await breathe();
    pedestal.add(first);
    await breathe();
    await pedestal.ready();
    return pedestal;
  }

  sleep(): Promise<void> {
    return this.renderer.sleep();
  }

  async wake(): Promise<void> {
    await this.renderer.wake();
    await this.ready();
  }

  private async ready(): Promise<void> {
    this.renderer.make([...SHADERS, ...PASSES]);
    await this.scene.preload(this.renderer);
    await this.renderer.ready();
  }

  setDark(dark: boolean): void {
    this.dark.value = dark ? 1 : 0;
  }

  resize(width: number, height: number, ratio: number): void {
    const { canvas } = this.renderer;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    this.pass.resize(
      Math.round(width * ratio),
      Math.round(height * ratio),
      4.6 * ratio,
      0.75 * ratio,
    );
    const aspect = width / height;
    this.camera.see(Math.max(2.05, 1.86 / aspect), aspect);
  }

  point(x: number): void {
    this.pointerX = x;
  }

  show(name: CubeName, progress: number): void {
    this.shown = name;
    this.progress = progress;
    if (!this.pieces.some((piece) => piece.name === name)) this.add(name);
  }

  private add(name: CubeName): void {
    const index = CUBES.findIndex((cube) => cube.name === name);
    const cube = CUBES[index];
    if (!cube) return;
    const coat = makeCoat(this.dark);
    coat.paint = 0;
    const item = MAKERS[cube.name](new Painter(coat, index + 2, 0.5), this.cast);
    const { low, high } = reachOf(item);
    const [wide, tall, deep] = minus(high, low);
    const scale = Math.min(ROOM / tall, 1.42 / Math.max(wide, deep));
    item.scale.setScalar(scale);
    coat.height = tall * scale;
    item.position.set((-(low[0] + high[0]) / 2) * scale, 0, 0);
    const turn = new Group();
    turn.add(item);
    this.table.add(turn);
    castShadows(item, coat, {
      back: -2,
      halfWidth: 2,
      height: 4,
      front: 2,
      floor: ink("#c9cddd"),
      wall: ink("#c9cddd"),
      radius: 0.8,
    });
    this.pieces.push({ name, turn, coat, near: 0, age: 0 });
    this.scene.gather();
  }

  frame(seconds: number): void {
    for (const piece of this.pieces) {
      const here = piece.name === this.shown;
      const leaving = this.pieces.some((other) => other !== piece && other.near > 0.35);
      piece.near = this.still
        ? Number(here)
        : ease(piece.near, here && !leaving ? 1.02 : 0, seconds, here ? 7 : 14);
      if (here && !this.still) piece.near = Math.min(1, piece.near);
      piece.turn.visible = piece.near > 0.02;
      piece.turn.scale.setScalar(Math.max(0.001, piece.near));
      piece.age = piece.near < 0.05 || this.still ? 0 : piece.age + seconds;
      piece.turn.rotation.y =
        FACING + Math.sin(piece.age * 0.6) * SWAY + this.pointerX * 0.15 - (1 - piece.near) * 0.5;
      piece.coat.paint = this.still
        ? this.progress
        : ease(piece.coat.paint, here ? this.progress : 0, seconds, 5);
      if (piece.coat.paint > 0.996) piece.coat.paint = 1;
    }
    const eased = this.pieces.flatMap(({ near, coat }) => [near, coat.paint]);
    this.onlySways = same(eased, this.eased);
    this.eased = eased;
    this.table.place();
    const inverse = undo(this.table.world);
    for (const { coat } of this.pieces) coat.inverse = inverse;
    this.pass.renderIfMoved(this.scene, this.camera, [
      ...eased,
      ...this.pieces.map(({ turn }) => turn.rotation.y),
    ]);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
