import { breathe } from "./breathe";
import type { Camera } from "./camera";
import type { Picture, Renderer, Shader } from "./renderer";
import { placed, reach } from "./space";
import { Mesh } from "./mesh";
import type { Matrix } from "./space";
import type { Group } from "./group";

/** What every part of one cube shares: how far it is painted, and where the cube stands. */
export type Coat = {
  /** 0 is the unpainted prototype, 1 the painted figure. */
  paint: number;
  /** How tall the cube is. The paint climbs from its floor. */
  height: number;
  /** Turns a point of the world into a point of the cube. */
  inverse: Matrix;
  readonly dark: { value: number };
};

/** How a part is drawn. Those made first are drawn first. */
export type Material = {
  readonly order: number;
  readonly shader: Shader;
  readonly coat: Coat;
  /** Four rows of four numbers, which the shader has names for. */
  readonly values: Float32Array;
  /** The number of the part, which tells the line round it from its neighbours'. */
  readonly part: number;
  readonly picture?: Picture | undefined;
  readonly bothSides: boolean;
};

type Ball = { readonly x: number; readonly y: number; readonly z: number; readonly r: number };

/** The ball that a row of points fits in. */
function ballOf(spots: Float32Array): Ball {
  const { low, high } = reach(spots);
  const x = (low[0] + high[0]) / 2;
  const y = (low[1] + high[1]) / 2;
  const z = (low[2] + high[2]) / 2;
  let r = 0;
  for (let i = 0; i < spots.length; i += 3)
    r = Math.max(
      r,
      Math.hypot((spots[i] ?? 0) - x, (spots[i + 1] ?? 0) - y, (spots[i + 2] ?? 0) - z),
    );
  return { x, y, z, r };
}

type Draw = {
  readonly id: number;
  readonly mesh: Mesh;
  readonly material: Material;
  readonly from: number;
  readonly count: number;
  /** A shadow falls outside its part, so it is always drawn. */
  readonly ball?: Ball;
};

/** Everything that stands under one group, as a list of things to draw. */
export class Scene {
  private draws: Draw[] = [];
  private readonly root: Group;

  constructor(root: Group) {
    this.root = root;
  }

  /** Takes in what was added to the group. */
  gather(): void {
    const draws: Draw[] = [];
    this.root.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const { corners, runs = [[0, corners.length]], spots } = mesh.solid;
      const ball = ballOf(spots);
      const add = (material: Material, from: number, count: number, within?: Ball) =>
        draws.push({
          id: draws.length,
          mesh,
          material,
          from: from * corners.BYTES_PER_ELEMENT,
          count,
          ...(within && { ball: within }),
        });
      for (const [i, [from, count]] of runs.entries()) {
        const finish = mesh.finishes[i];
        if (finish) add(finish, from, count, ball);
      }
      for (const shadow of mesh.shadows) add(shadow, 0, corners.length);
    });
    this.draws = draws;
  }

  /** Sends everything to the card bit by bit, so the first picture does not have to. */
  async preload(renderer: Renderer): Promise<void> {
    for (const { mesh, material } of this.draws) {
      renderer.solid(mesh.solid);
      if (material.picture) renderer.picture(material.picture);
      await breathe();
    }
  }

  draw(renderer: Renderer, camera: Camera): void {
    const { gl } = renderer;
    const side = Math.hypot(1, camera.wide);
    const top = Math.hypot(1, camera.tall);
    const seen = ({ mesh, ball }: Draw): boolean => {
      if (!mesh.shown) return false;
      if (!ball) return true;
      const m = mesh.world;
      const [x, y, z] = placed(m, [ball.x, ball.y, ball.z]);
      const r =
        ball.r *
        Math.max(
          Math.hypot(m[0], m[1], m[2]),
          Math.hypot(m[4], m[5], m[6]),
          Math.hypot(m[8], m[9], m[10]),
        );
      const far = camera.z - z;
      return (
        Math.abs(x) - far * camera.wide <= r * side && Math.abs(y) - far * camera.tall <= r * top
      );
    };
    // The first made comes first, and the nearest of what has one finish.
    this.draws.sort(
      (a, b) =>
        a.material.order - b.material.order || b.mesh.world[14] - a.mesh.world[14] || a.id - b.id,
    );
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    const projection = camera.projection();
    const begun = new Map<Shader, Coat | undefined>();
    let shader: Shader | undefined;
    let material: Material | undefined;
    for (const draw of this.draws) {
      if (!seen(draw)) continue;
      const next = draw.material;
      const { program, at } = renderer.program(next.shader);
      if (next !== material) {
        material = next;
        const { coat } = next;
        if (next.shader !== shader) {
          shader = next.shader;
          gl.useProgram(program);
          if (!begun.has(shader)) {
            gl.uniformMatrix4fv(at("uProjection"), false, projection);
            gl.uniform3f(at("uEye"), 0, 0, camera.z);
          }
        }
        if (begun.get(shader) !== coat) {
          begun.set(shader, coat);
          gl.uniformMatrix4fv(at("uInverse"), false, coat.inverse);
          gl.uniform3f(at("uCoat"), coat.paint, coat.height, coat.dark.value);
        }
        gl.uniform4fv(at("uFinish"), next.values);
        if (next.picture) gl.bindTexture(gl.TEXTURE_2D, renderer.picture(next.picture));
        if (next.bothSides) gl.disable(gl.CULL_FACE);
        else gl.enable(gl.CULL_FACE);
      }
      const { solid, world } = draw.mesh;
      gl.uniformMatrix4fv(at("uModel"), false, world);
      gl.bindVertexArray(renderer.solid(solid));
      gl.drawElements(
        gl.TRIANGLES,
        draw.count,
        solid.corners.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
        draw.from,
      );
    }
    gl.bindVertexArray(null);
  }
}
