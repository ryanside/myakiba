import {
  Box3,
  Group,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { StickerPass } from "./composite";
import { CUBES } from "./cubes";
import type { CubeName } from "./cubes";
import { turned } from "./geometry";
import type { Cast } from "./items/cast";
import { MAKERS } from "./items/makers";
import { Painter, castShadows, ink, makeCoat } from "./toon";
import type { Coat } from "./toon";

const ROOM = 1.5;

type Piece = {
  readonly name: CubeName;
  readonly turn: Group;
  readonly coat: Coat;
  near: number;
  /** Seconds it has stood here. */
  age: number;
};

/** It faces the reader, a little to the right, and sways evenly to both sides from there. */
const FACING = 0.12;
const SWAY = 0.2;

const ease = (from: number, to: number, seconds: number, rate: number) =>
  to + (from - to) * Math.exp(-rate * seconds);

/** The turntable beside the page. It shows one item, painted as far as it is told. */
export class Pedestal {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(16, 1, 1, 60);
  private readonly pass: StickerPass;
  private readonly dark = { value: 0 };
  private readonly table = new Group();
  private readonly pieces: Piece[] = [];
  private readonly pointer = new Vector2(0, 0);
  private readonly cast: Cast;
  private shown: CubeName | null = null;
  private progress = 0;
  still = false;

  constructor(canvas: HTMLCanvasElement, cast: Cast) {
    this.cast = cast;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    this.pass = new StickerPass(this.dark);
    this.scene.add(this.table);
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

  setDark(dark: boolean): void {
    this.dark.value = dark ? 1 : 0;
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.pass.resize(
      Math.round(width * ratio),
      Math.round(height * ratio),
      4.6 * ratio,
      0.75 * ratio,
    );
    this.camera.aspect = width / height;
    const tall = Math.max(2.05, 1.86 / this.camera.aspect);
    this.camera.position.set(0, 0, tall / 2 / Math.tan((this.camera.fov * Math.PI) / 360));
    this.camera.updateProjectionMatrix();
  }

  point(x: number, y: number): void {
    this.pointer.set(x, y);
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
    coat.paint.value = 0;
    const item = MAKERS[cube.name](new Painter(coat, index + 2, 0.5), this.cast);
    const size = new Box3().setFromObject(item).getSize(new Vector3());
    const scale = Math.min(ROOM / size.y, 1.42 / Math.max(size.x, size.z));
    item.scale.setScalar(scale);
    coat.span.value.set(0, size.y * scale, 0, 0);
    const middle = new Box3().setFromObject(item).getCenter(new Vector3());
    item.position.set(-middle.x, 0, 0);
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
  }

  frame(seconds: number): void {
    this.table.updateMatrixWorld(true);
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
        FACING + Math.sin(piece.age * 0.6) * SWAY + this.pointer.x * 0.15 - (1 - piece.near) * 0.5;
      piece.coat.paint.value = this.still
        ? this.progress
        : ease(piece.coat.paint.value, here ? this.progress : 0, seconds, 5);
      if (piece.coat.paint.value > 0.996) piece.coat.paint.value = 1;
      piece.turn.updateMatrixWorld(true);
      piece.coat.inverse.value.copy(new Matrix4().copy(this.table.matrixWorld).invert());
    }
    this.pass.render(this.renderer, this.scene, this.camera);
  }

  dispose(): void {
    this.pass.dispose();
    this.renderer.dispose();
  }
}
