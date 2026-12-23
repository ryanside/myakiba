import { Triple, unmoved } from "./space";
import type { Matrix } from "./space";

/** Writes a direction, or a point for the last column, as it stands inside `parent` into one column. */
function write(
  into: Matrix,
  column: 0 | 4 | 8 | 12,
  parent: Matrix,
  x: number,
  y: number,
  z: number,
): void {
  const far = column === 12 ? 1 : 0;
  into[column] = parent[0] * x + parent[4] * y + parent[8] * z + parent[12] * far;
  into[column + 1] = parent[1] * x + parent[5] * y + parent[9] * z + parent[13] * far;
  into[column + 2] = parent[2] * x + parent[6] * y + parent[10] * z + parent[14] * far;
}

/** Something that stands in the scene, with whatever moves along with it. */
export class Group {
  name = "";
  visible = true;
  /** Whether it and all it stands in are visible. */
  shown = true;
  /** Leaves its shadow out. */
  noShadow = false;
  readonly position = new Triple(0);
  /** Turns about z first, then y, then x. `leansLast` turns about y, then x, then z. */
  readonly rotation = new Triple(0);
  leansLast = false;
  readonly scale = new Triple(1);
  readonly children: Group[] = [];
  readonly world = unmoved();

  add(...children: readonly Group[]): void {
    this.children.push(...children);
  }

  traverse(visit: (part: Group) => void): void {
    visit(this);
    for (const child of this.children) child.traverse(visit);
  }

  /** Works out where it and everything in it stand. */
  place(parent: Matrix = unmoved(), shown = true): void {
    this.shown = shown && this.visible;
    const { position, rotation, scale, world } = this;
    const a = Math.cos(rotation.x);
    const b = Math.sin(rotation.x);
    const c = Math.cos(rotation.y);
    const d = Math.sin(rotation.y);
    const e = Math.cos(rotation.z);
    const f = Math.sin(rotation.z);
    const { x: wide, y: tall, z: deep } = scale;
    if (this.leansLast) {
      write(
        world,
        0,
        parent,
        (c * e - d * b * f) * wide,
        (c * f + d * b * e) * wide,
        -a * d * wide,
      );
      write(world, 4, parent, -a * f * tall, a * e * tall, b * tall);
      write(world, 8, parent, (d * e + c * b * f) * deep, (d * f - c * b * e) * deep, a * c * deep);
    } else {
      write(world, 0, parent, c * e * wide, (a * f + b * e * d) * wide, (b * f - a * e * d) * wide);
      write(
        world,
        4,
        parent,
        -c * f * tall,
        (a * e - b * f * d) * tall,
        (b * e + a * f * d) * tall,
      );
      write(world, 8, parent, d * deep, -b * c * deep, a * c * deep);
    }
    write(world, 12, parent, position.x, position.y, position.z);
    for (const child of this.children) child.place(world, this.shown);
  }
}
