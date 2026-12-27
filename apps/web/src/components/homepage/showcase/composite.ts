import type { Renderer, Shader } from "./gl/renderer";
import type { Camera } from "./gl/camera";
import type { Scene } from "./gl/scene";
import { plane } from "./gl/solids";

const VERTEX = `
layout(location = 0) in vec3 position;
layout(location = 2) in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const TILE = 4;

const FRAGMENT = `
uniform sampler2D uColor;
uniform sampler2D uId;
uniform sampler2D uNear;
uniform vec2 uTexel;
uniform float uRim;
uniform float uLine;
uniform float uDark;
in vec2 vUv;
out vec4 oColor;

const int TURNS = 20;

struct Spot {
  float item;
  float part;
  bool filled;
};

Spot spotAt(vec2 at) {
  vec2 id = floor(texture(uId, at).rg * 255.0 + 0.5);
  return Spot(id.x, id.y, id.x > 0.5);
}

void main() {
  ivec2 size = textureSize(uId, 0);
  Spot here = spotAt(vUv);
  vec4 color = texture(uColor, vUv);

  float edge = 0.0;
  vec3 darkest = color.rgb;
  float light = dot(color.rgb, vec3(0.33));
  float outside = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    vec2 at = vUv + vec2(cos(a), sin(a)) * uTexel * uLine;
    Spot there = spotAt(at);
    if (there.item != here.item || there.part != here.part) {
      edge += 1.0;
      vec3 c = texture(uColor, at).rgb;
      float l = dot(c, vec3(0.33));
      if (there.filled && l < light) { light = l; darkest = c; }
    }
    if (there.filled != here.filled) outside += 1.0;
  }

  vec3 result = color.rgb;
  float alpha = here.filled ? 1.0 : 0.0;
  vec3 hair = mix(vec3(0.71, 0.71, 0.73), vec3(0.36, 0.36, 0.38), uDark);

  if (here.item > 1.5) {
    result = mix(result, darkest * 0.62, min(1.0, edge / 3.5) * 0.9);
  } else if (here.filled) {
    if (here.part < 2.5) result = mix(result, hair, min(1.0, edge / 3.5));
  }
  if (outside > 0.0) {
    result = mix(result, hair, min(1.0, outside / 3.0));
    if (!here.filled) alpha = min(1.0, outside / 4.0);
  }

  if (here.item < 1.5 && texelFetch(uNear, ivec2(vUv * vec2(size)) / ${TILE}, 0).r > 0.5) {
    float rim = 0.0;
    float far = 0.0;
    for (int ring = 0; ring < 3; ring++) {
      float r = uRim * (0.45 + 0.275 * float(ring));
      for (int i = 0; i < TURNS; i++) {
        float a = (float(i) + 0.5 * float(ring)) * 6.2831853 / float(TURNS);
        vec2 dir = vec2(cos(a), sin(a)) * uTexel;
        if (texture(uId, vUv + dir * r).r * 255.0 > 1.5) rim = 1.0;
        if (ring == 2 && texture(uId, vUv + dir * (uRim + uLine * 1.6)).r * 255.0 > 1.5) far = 1.0;
      }
    }
    if (rim > 0.5) {
      result = vec3(1.0);
      alpha = 1.0;
    } else if (far > 0.5) {
      result = here.filled ? result * 0.8 : hair;
      alpha = 1.0;
    }
  }
  oColor = vec4(result * alpha, alpha);
}`;

const STICKER: Shader = { vertex: VERTEX, fragment: FRAGMENT };

const TILES: Shader = {
  vertex: VERTEX,
  fragment: `
uniform sampler2D uId;
out vec4 oNear;
void main() {
  ivec2 last = textureSize(uId, 0) - 1;
  ivec2 from = ivec2(gl_FragCoord.xy) * ${TILE};
  float near = 0.0;
  for (int i = 0; i < ${TILE * TILE}; i++) {
    ivec2 at = min(from + ivec2(i % ${TILE}, i / ${TILE}), last);
    if (texelFetch(uId, at, 0).r * 255.0 > 1.5) near = 1.0;
  }
  oNear = vec4(near);
}`,
};

const SPREAD: Shader = {
  vertex: VERTEX,
  fragment: `
uniform sampler2D uTiles;
uniform int uReach;
out vec4 oNear;
void main() {
  ivec2 last = textureSize(uTiles, 0) - 1;
  ivec2 here = ivec2(gl_FragCoord.xy);
  float near = 0.0;
  for (int y = -uReach; y <= uReach; y++)
    for (int x = -uReach; x <= uReach; x++)
      near = max(near, texelFetch(uTiles, clamp(here + ivec2(x, y), ivec2(0), last), 0).r);
  oNear = vec4(near);
}`,
};

export const PASSES = [STICKER, TILES, SPREAD] as const;

const PAGE = plane(2, 2);

export const same = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function unbindSoTheNextFrameCanDraw(gl: WebGL2RenderingContext, pictures: number): void {
  for (let i = 0; i < pictures; i += 1) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  gl.activeTexture(gl.TEXTURE0);
}

export class StickerPass {
  private readonly renderer: Renderer;
  private readonly dark: { readonly value: number };
  private width = 4;
  private height = 4;
  private rim = 8;
  private line = 1.4;
  private drawnPose: readonly number[] = [];

  constructor(renderer: Renderer, dark: { readonly value: number }) {
    this.renderer = renderer;
    this.dark = dark;
  }

  resize(width: number, height: number, rim: number, line: number): void {
    this.width = width;
    this.height = height;
    this.rim = rim;
    this.line = line;
    this.drawnPose = [];
  }

  renderIfMoved(scene: Scene, camera: Camera, pose: readonly number[]): void {
    const { renderer, width, height } = this;
    const { gl, canvas } = renderer;
    if (renderer.lost) return;
    const next = [renderer.timesEmptied, this.dark.value, ...pose];
    if (same(next, this.drawnPose)) return;
    this.drawnPose = next;
    const target = renderer.sheet(width, height, TILE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT + gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    scene.draw(renderer, camera);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(renderer.solid(PAGE));
    const page = () => gl.drawElements(gl.TRIANGLES, PAGE.corners.length, gl.UNSIGNED_SHORT, 0);
    const [tiles, near] = target.tiles;
    gl.viewport(0, 0, target.across, target.down);
    const marks = renderer.program(TILES);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tiles.frame);
    gl.useProgram(marks.program);
    gl.bindTexture(gl.TEXTURE_2D, target.pictures[1]);
    page();
    const spread = renderer.program(SPREAD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, near.frame);
    gl.useProgram(spread.program);
    gl.uniform1i(spread.at("uReach"), Math.ceil((this.rim + this.line * 1.6 + 1) / TILE));
    gl.bindTexture(gl.TEXTURE_2D, tiles.picture);
    page();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const { program, at } = renderer.program(STICKER);
    gl.useProgram(program);
    gl.uniform1i(at("uColor"), 0);
    gl.uniform1i(at("uId"), 1);
    gl.uniform1i(at("uNear"), 2);
    gl.uniform2f(at("uTexel"), 1 / width, 1 / height);
    gl.uniform1f(at("uRim"), this.rim);
    gl.uniform1f(at("uLine"), this.line);
    gl.uniform1f(at("uDark"), this.dark.value);
    const read = [...target.pictures, near.picture];
    for (const [i, picture] of read.entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, picture);
    }
    page();
    gl.bindVertexArray(null);
    unbindSoTheNextFrameCanDraw(gl, read.length);
  }
}
