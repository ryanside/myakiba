import { ink, shadeOf } from "./gl/color";
import type { Color } from "./gl/color";
import type { Picture, Shader } from "./gl/renderer";
import type { Coat, Material } from "./gl/scene";
import type { Solid } from "./gl/solids";
import { unit, unmoved } from "./gl/space";
import { Mesh } from "./gl/mesh";
import type { Group } from "./gl/group";

/** Where the light stands, seen from inside a cube: over the left shoulder. */
const LIGHT = unit([-0.62, 0.74, 0.6]);

export function makeCoat(dark: Coat["dark"], height = 1): Coat {
  return { paint: 1, height, inverse: unmoved(), dark };
}

/** What every shader here starts with. `uFinish` holds a material's own numbers. */
const SHARED = `
uniform mat4 uProjection;
uniform vec3 uEye;
uniform mat4 uModel;
uniform mat4 uInverse;
uniform vec3 uCoat;
uniform vec4 uFinish[4];
const vec3 uLight = vec3(${LIGHT.join(", ")});
#define uPaint uCoat.x
#define uHeight uCoat.y
#define uDark uCoat.z
`;

const CORNER = `
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
`;

const FINISH = `
#define uColor uFinish[0].rgb
#define uGloss uFinish[0].a
#define uShade uFinish[1].rgb
#define uFlat uFinish[1].a
#define uNight uFinish[2]
#define uId uFinish[3].xy
#define uNear uFinish[3].z
#define uGlare uFinish[3].w
`;

const VERTEX = `${SHARED}${CORNER}${FINISH}
out vec3 vNormal;
out vec3 vCube;
out vec3 vView;
out vec2 vUv;
void main() {
  vec4 world = uModel * vec4(position, 1.0);
  vCube = (uInverse * world).xyz;
  vNormal = normalize(mat3(uInverse) * mat3(uModel) * normal);
  vView = normalize(mat3(uInverse) * (uEye - world.xyz));
  vUv = uv;
  gl_Position = uProjection * world;
  // An item wins over the frame it stands in, so it leans out of its cube.
  vec4 nearer = uProjection * vec4(world.xyz + normalize(uEye - world.xyz) * uNear, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

/** Grey plastic keeps a colour's lightness and drops the colour. */
const PROTOTYPE = `
vec3 prototype(vec3 c, float dark) {
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  return mix(vec3(0.74 + 0.22 * l), vec3(0.2 + 0.3 * l), dark);
}
/** Paint climbs from the cube's floor with a wavy edge. */
float painted(vec3 at, float paint, float height) {
  float up = at.y / height;
  float edge = paint * 1.16 - 0.08 + 0.022 * sin(at.x * 13.0 + at.z * 7.0) + 0.014 * sin(at.x * 29.0);
  return paint >= 1.0 ? 1.0 : step(up, edge);
}`;

const FRAGMENT = `${SHARED}${FINISH}
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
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
  if (uNight.a < 0.5) color = mix(grey, color, painted(vCube, uPaint, uHeight));
  oColor = vec4(color, 1.0);
  oId = vec4(uId / 255.0, 0.0, 1.0);
}`;

const PLAIN: Shader = { vertex: VERTEX, fragment: FRAGMENT };
const MAPPED: Shader = { vertex: VERTEX, fragment: `#define MAPPED\n${FRAGMENT}` };
const CUT: Shader = { vertex: VERTEX, fragment: `#define MAPPED\n#define CUT\n${FRAGMENT}` };

export type Finish = {
  /** Where the highlight starts, from 0 to 1. 2 leaves it out. */
  readonly gloss?: number;
  readonly map?: Picture;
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
  readonly like?: Mesh | undefined;
};

let made = 0;

type Row = readonly [number, number, number, number];

const rows = (...four: readonly [Row, Row, Row, Row]) => new Float32Array(four.flat());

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

  material(hex: string, finish: Finish = {}): Material {
    this.part += 1;
    const color = ink(hex);
    const shade = finish.shade === undefined ? shadeOf(color) : ink(finish.shade);
    const part = finish.like?.finishes[0]?.part ?? (this.part % 250) + 1;
    const withMap = finish.cut === true ? CUT : MAPPED;
    made += 1;
    return {
      order: made,
      shader: finish.map ? withMap : PLAIN,
      coat: this.coat,
      part,
      picture: finish.map,
      bothSides: finish.bothSides === true,
      values: rows(
        [...color, finish.gloss ?? 2],
        [...shade, finish.flat === true ? 1 : 0],
        finish.night === undefined ? [0, 0, 0, 0] : [...ink(finish.night), 1],
        [this.item, part, this.near, finish.glare ?? 0],
      ),
    };
  }

  mesh(solid: Solid, hex: string, finish: Finish = {}): Mesh {
    return new Mesh(solid, this.material(hex, finish));
  }
}

const BOX = `
#define uFloor uFinish[0].rgb
#define uBack uFinish[0].a
#define uBackColor uFinish[1].rgb
#define uWall uFinish[1].a
#define uBox uFinish[2]
`;

const SHADOW_VERTEX = `${SHARED}${CORNER}${BOX}
out vec3 vAt;
void main() {
  vec4 world = uModel * vec4(position, 1.0);
  vec3 p = (uInverse * world).xyz;
  vec3 onFloor = p - uLight * (max(p.y, 0.0) / uLight.y);
  vec3 onWall = p - uLight * ((p.z - uBack) / uLight.z);
  onFloor.y = 0.004;
  onWall.z = uBack + 0.004;
  vAt = uWall > 0.5 ? onWall : onFloor;
  gl_Position = uProjection * inverse(uInverse) * vec4(vAt, 1.0);
}`;

const SHADOW_FRAGMENT = `${SHARED}${BOX}
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oId;
in vec3 vAt;
${PROTOTYPE}
void main() {
  if (abs(vAt.x) > uBox.x || vAt.y < 0.0 || vAt.y > uBox.y) discard;
  if (uBox.w > 0.0 && length(vAt.xz) > uBox.w) discard;
  if (uWall < 0.5 && (vAt.z < uBack || vAt.z > uBox.z)) discard;
  vec3 color = uWall > 0.5 ? uBackColor : uFloor;
  vec3 grey = prototype(color, uDark) * 0.93;
  vec3 onTable = mix(color, vec3(0.075, 0.075, 0.085), uDark);
  oColor = vec4(uBox.w > 0.0 ? onTable : mix(grey, color, painted(vAt, uPaint, uHeight)), 1.0);
  oId = vec4(1.0 / 255.0, uWall > 0.5 ? 3.0 / 255.0 : 4.0 / 255.0, 0.0, 1.0);
}`;

const SHADOW: Shader = { vertex: SHADOW_VERTEX, fragment: SHADOW_FRAGMENT };

/** Every shader a stage draws with, to have them made before it does. */
export const SHADERS = [PLAIN, MAPPED, CUT, SHADOW];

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
export function castShadows(item: Group, coat: Coat, box: ShadowBox): void {
  const make = (wall: number): Material => {
    made += 1;
    return {
      order: made,
      shader: SHADOW,
      coat,
      part: 0,
      bothSides: true,
      values: rows(
        [...box.floor, box.back],
        [...box.wall, wall],
        [box.halfWidth, box.height, box.front, box.radius ?? 0],
        [0, 0, 0, 0],
      ),
    };
  };
  const shadows = box.radius === undefined ? [make(0), make(1)] : [make(0)];
  item.traverse((part) => {
    if (part instanceof Mesh && !part.noShadow) part.shadows.push(...shadows);
  });
}
