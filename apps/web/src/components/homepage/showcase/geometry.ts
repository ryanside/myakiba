import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Vector2,
  Vector3,
  "Shape" as Outline,
  "ShapeGeometry" as OutlineGeometry,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ExtrudeGeometryOptions, Path } from "three";

/** A flat outline to cut a part from. three has its own word for it. */
export { "Shape" as Outline } from "three";

export type Spot = readonly [number, number, number];

/** A soft strand along a line of points: hair, limbs, ears. `width` says how thick it is at `t`. */
export function strand(
  points: readonly Spot[],
  width: (t: number) => number,
  { flat = 1, sides = 18, steps = 36 } = {},
): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  const frames = curve.computeFrenetFrames(steps, false);
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const at = curve.getPointAt(t);
    const normal = frames.normals[i] ?? new Vector3(1, 0, 0);
    const binormal = frames.binormals[i] ?? new Vector3(0, 1, 0);
    const r = Math.max(0.0005, width(t));
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const p = at
        .clone()
        .addScaledVector(normal, Math.cos(a) * r)
        .addScaledVector(binormal, Math.sin(a) * r * flat);
      positions.push(p.x, p.y, p.z);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    "uv",
    new Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2),
  );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function turned(profile: readonly (readonly [number, number])[], sides = 48): LatheGeometry {
  return new LatheGeometry(
    profile.map(([x, y]) => new Vector2(x, y)),
    sides,
  );
}

export function roundedRect(
  target: Path,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y);
  target.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  target.lineTo(x + w, y + h - r);
  target.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  target.lineTo(x + r, y + h);
  target.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  target.lineTo(x, y + r);
  target.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
}

export function plate(outline: Outline, depth: number, bevel = 0.02): BufferGeometry {
  const options: ExtrudeGeometryOptions = {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 28,
  };
  // Round edges are shaded round, corners stay corners.
  const geometry = toCreasedNormals(new ExtrudeGeometry(outline, options), 0.6);
  geometry.translate(0, 0, -depth / 2 + bevel);
  return geometry;
}

/** A flat part with no thickness. */
export function cutout(outline: Outline): BufferGeometry {
  return new OutlineGeometry(outline, 20);
}

export function starOutline(points: number, outer: number, inner: number, turn = 0): Outline {
  const outline = new Outline();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2 + turn;
    if (i === 0) outline.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else outline.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  outline.closePath();
  return outline;
}

/** A picture drawn once on a canvas and put on a part. */
export function drawn(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (pen) draw(pen);
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

export const FONT = '"Inter Variable", system-ui, sans-serif';
