import {
  Color,
  DoubleSide,
  FrontSide,
  GLSL3,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector3,
  Vector4,
} from "three";
import type { BufferGeometry, Object3D, Texture } from "three";

/** Where the light stands, seen from inside a cube: over the left shoulder. */
const LIGHT = new Vector3(-0.62, 0.74, 0.6).normalize();

/** What every part of one cube shares: how far it is painted, and where the cube stands. */
export type Coat = {
  /** 0 is the unpainted prototype, 1 the painted figure. */
  readonly paint: { value: number };
  /** Turns a point of the world into a point of the cube. */
  readonly inverse: { value: Matrix4 };
  /** The cube's floor height the paint starts from, and how tall it is. */
  readonly span: { value: Vector4 };
  readonly dark: { value: number };
};

export function makeCoat(dark: { value: number }): Coat {
  return {
    paint: { value: 1 },
    inverse: { value: new Matrix4() },
    span: { value: new Vector4(0, 1, 0, 0) },
    dark,
  };
}

const VERTEX = `
uniform mat4 uInverse;
uniform float uNear;
out vec3 vNormal;
out vec3 vCube;
out vec3 vView;
out vec2 vUv;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vCube = (uInverse * world).xyz;
  vNormal = normalize(mat3(uInverse) * mat3(modelMatrix) * normal);
  vView = normalize(mat3(uInverse) * (cameraPosition - world.xyz));
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
  // An item wins over the frame it stands in, so it leans out of its cube.
  vec4 nearer = projectionMatrix * viewMatrix * vec4(world.xyz + normalize(cameraPosition - world.xyz) * uNear, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

/** Grey plastic keeps a colour's lightness and drops the colour. */
const PROTOTYPE = `
vec3 prototype(vec3 c, float dark) {
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  return mix(vec3(0.74 + 0.22 * l), vec3(0.2 + 0.3 * l), dark);
}
/** Paint climbs from the cube's floor with a wavy edge. */
float painted(vec3 at, float paint, vec4 span) {
  float up = (at.y - span.x) / span.y;
  float edge = paint * 1.16 - 0.08 + 0.022 * sin(at.x * 13.0 + at.z * 7.0) + 0.014 * sin(at.x * 29.0);
  return paint >= 1.0 ? 1.0 : step(up, edge);
}`;

const FRAGMENT = `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
uniform vec3 uColor;
uniform vec3 uShade;
uniform vec3 uLight;
uniform float uPaint;
uniform vec4 uSpan;
uniform float uDark;
uniform float uGloss;
uniform float uFlat;
uniform vec2 uId;
uniform vec4 uNight;
uniform float uGlare;
#ifdef MAPPED
uniform sampler2D uMap;
#endif
in vec3 vNormal;
in vec3 vCube;
in vec3 vView;
in vec2 vUv;
${PROTOTYPE}
void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
  float lit = dot(n, uLight);
  float shade = uFlat > 0.5 ? 1.0 : smoothstep(0.06, 0.085, lit);
  vec3 base = uColor;
  vec3 dim = uShade;
  float night = uNight.a * uDark;
  base = mix(base, uNight.rgb, night);
  dim = mix(dim, uNight.rgb * 0.62, night);
#ifdef MAPPED
  vec4 map = texture(uMap, vUv);
#ifdef CUT
  if (map.a < 0.5) discard;
  map.a = 1.0;
#endif
  dim = mix(dim, map.rgb * (uShade / max(uColor, vec3(0.02))), map.a);
  base = mix(base, map.rgb, map.a);
#endif
  vec3 color = mix(dim, base, shade);
  float slant = vCube.x + vCube.y * 0.62 + vCube.z * 0.3;
  float band = fract((slant + uGlare) * 0.8);
  if (uGlare > 0.0 && (band < 0.17 || (band > 0.21 && band < 0.25))) color = mix(color, vec3(1.0), 0.13);
  vec3 half_ = normalize(uLight + normalize(vView));
  float shine = smoothstep(uGloss, uGloss + 0.006, dot(n, half_));
  color = mix(color, vec3(1.0), shine * 0.92);
  vec3 grey = prototype(base, uDark) * mix(0.86, 1.0, shade);
  if (uNight.a < 0.5) color = mix(grey, color, painted(vCube, uPaint, uSpan));
  oColor = vec4(color, 1.0);
  oId = vec4(uId / 255.0, 0.0, 1.0);
}`;

/** The darker step of a colour: deeper and a little richer, never grey. */
export function shadeOf(color: Color, depth = 0.74): Color {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  const cooler = hsl.s < 0.08 ? hsl.h : hsl.h;
  const shade = new Color().setHSL(cooler, Math.min(1, hsl.s * 1.04), hsl.l * depth);
  if (hsl.s < 0.08) shade.lerp(new Color(0.62, 0.64, 0.86).multiplyScalar(hsl.l), 0.45);
  return shade;
}

/** Colours go to the screen as they are written: nothing here is lit by a real lamp. */
export function ink(hex: string): Color {
  const color = new Color();
  color.setStyle(hex, "");
  return color;
}

export type Finish = {
  /** Where the highlight starts, from 0 to 1. 2 leaves it out. */
  readonly gloss?: number;
  readonly map?: Texture;
  /** Leaves out what is clear in the picture. */
  readonly cut?: boolean;
  readonly shade?: string;
  readonly flat?: boolean;
  readonly bothSides?: boolean;
  /** The colour it has on a dark page. It is part of the cabinet, so it is never a prototype. */
  readonly night?: string;
  /** Shifts the streaks of light on the glass behind an item. 0 leaves them out. */
  readonly glare?: number;
  /** Belongs to a part that is already there, so no line runs round it. */
  readonly like?: Mesh;
};

/** Paints the parts of one item and counts them, so a line is drawn wherever two meet. */
export class Painter {
  private part = 0;
  readonly coat: Coat;
  readonly item: number;
  private readonly near: number;

  constructor(coat: Coat, item: number, near = 0) {
    this.coat = coat;
    this.item = item;
    this.near = near;
  }

  material(hex: string, finish: Finish = {}): ShaderMaterial {
    this.part += 1;
    const color = ink(hex);
    const { coat } = this;
    const night = finish.night === undefined ? null : ink(finish.night);
    const like = finish.like?.material;
    const part =
      like instanceof ShaderMaterial ? like.uniforms.uId?.value[1] : (this.part % 250) + 1;
    return new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: finish.bothSides === true ? DoubleSide : FrontSide,
      defines: {
        ...(finish.map && { MAPPED: "" }),
        ...(finish.cut === true && { CUT: "" }),
      },
      uniforms: {
        uColor: { value: color },
        uShade: { value: finish.shade === undefined ? shadeOf(color) : ink(finish.shade) },
        uLight: { value: LIGHT },
        uPaint: coat.paint,
        uSpan: coat.span,
        uDark: coat.dark,
        uInverse: coat.inverse,
        uGloss: { value: finish.gloss ?? 2 },
        uFlat: { value: finish.flat === true ? 1 : 0 },
        uId: { value: [this.item, part] },
        uNear: { value: this.near },
        uNight: { value: new Vector4(night?.r, night?.g, night?.b, night === null ? 0 : 1) },
        uGlare: { value: finish.glare ?? 0 },
        uMap: { value: finish.map ?? null },
      },
    });
  }

  mesh(geometry: BufferGeometry, hex: string, finish: Finish = {}): Mesh {
    return new Mesh(geometry, this.material(hex, finish));
  }

  /** Another mesh of the same part: no line where the two meet. */
  more(geometry: BufferGeometry, like: Mesh): Mesh {
    return new Mesh(geometry, like.material);
  }
}

const SHADOW_VERTEX = `
uniform mat4 uInverse;
uniform vec3 uLight;
uniform float uBack;
uniform float uWall;
out vec3 vAt;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 p = (uInverse * world).xyz;
  vec3 onFloor = p - uLight * (max(p.y, 0.0) / uLight.y);
  vec3 onWall = p - uLight * ((p.z - uBack) / uLight.z);
  onFloor.y = 0.004;
  onWall.z = uBack + 0.004;
  vAt = uWall > 0.5 ? onWall : onFloor;
  gl_Position = projectionMatrix * viewMatrix * inverse(uInverse) * vec4(vAt, 1.0);
}`;

const SHADOW_FRAGMENT = `
precision highp float;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
uniform vec3 uFloor;
uniform vec3 uBackColor;
uniform float uBack;
uniform float uWall;
uniform float uPaint;
uniform vec4 uSpan;
uniform float uDark;
uniform vec4 uBox;
in vec3 vAt;
${PROTOTYPE}
void main() {
  if (abs(vAt.x) > uBox.x || vAt.y < 0.0 || vAt.y > uBox.y) discard;
  if (uBox.w > 0.0 && length(vAt.xz) > uBox.w) discard;
  if (uWall < 0.5 && (vAt.z < uBack || vAt.z > uBox.z)) discard;
  vec3 color = uWall > 0.5 ? uBackColor : uFloor;
  vec3 grey = prototype(color, uDark) * 0.93;
  vec3 onTable = mix(color, vec3(0.075, 0.075, 0.085), uDark);
  oColor = vec4(uBox.w > 0.0 ? onTable : mix(grey, color, painted(vAt, uPaint, uSpan)), 1.0);
  oId = vec4(1.0 / 255.0, uWall > 0.5 ? 3.0 / 255.0 : 4.0 / 255.0, 0.0, 1.0);
}`;

export type ShadowBox = {
  readonly back: number;
  readonly halfWidth: number;
  readonly height: number;
  readonly front: number;
  readonly floor: Color;
  readonly wall: Color;
  /** The floor is a round table this wide, with no wall behind it. */
  readonly radius?: number;
};

/** Throws the item's flat, hard shadow onto its cube's floor and back wall. */
export function castShadows(item: Object3D, coat: Coat, box: ShadowBox): void {
  const make = (wall: number) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SHADOW_VERTEX,
      fragmentShader: SHADOW_FRAGMENT,
      side: DoubleSide,
      uniforms: {
        uInverse: coat.inverse,
        uLight: { value: LIGHT },
        uPaint: coat.paint,
        uSpan: coat.span,
        uDark: coat.dark,
        uWall: { value: wall },
        uBack: { value: box.back },
        uBox: { value: new Vector4(box.halfWidth, box.height, box.front, box.radius ?? 0) },
        uFloor: { value: box.floor },
        uBackColor: { value: box.wall },
      },
    });
  const materials = box.radius === undefined ? [make(0), make(1)] : [make(0)];
  const solids: Mesh[] = [];
  item.traverse((part) => {
    if (part instanceof Mesh && part.userData.noShadow !== true) solids.push(part);
  });
  for (const solid of solids) {
    for (const material of materials) {
      const shadow = new Mesh(solid.geometry, material);
      shadow.frustumCulled = false;
      solid.add(shadow);
    }
  }
}
