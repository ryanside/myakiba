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

/** Cuts every item out like a sticker: a white rim all the way round and one thin line outside it.
    Inside, a line of the darker colour runs wherever two parts meet. */
const FRAGMENT = `
uniform sampler2D uColor;
uniform sampler2D uId;
uniform vec2 uTexel;
uniform float uRim;
uniform float uLine;
uniform float uDark;
in vec2 vUv;
out vec4 oColor;

const int TURNS = 20;

void main() {
  ivec2 size = textureSize(uId, 0);
  vec4 here = texture(uId, vUv);
  vec4 color = texture(uColor, vUv);
  float item = floor(here.r * 255.0 + 0.5);
  float part = floor(here.g * 255.0 + 0.5);

  float edge = 0.0;
  vec3 darkest = color.rgb;
  float light = dot(color.rgb, vec3(0.33));
  float outside = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    vec2 at = vUv + vec2(cos(a), sin(a)) * uTexel * uLine;
    vec4 there = texture(uId, at);
    float otherItem = floor(there.r * 255.0 + 0.5);
    float otherPart = floor(there.g * 255.0 + 0.5);
    if (otherItem != item || otherPart != part) {
      edge += 1.0;
      vec3 c = texture(uColor, at).rgb;
      float l = dot(c, vec3(0.33));
      if (there.a > 0.5 && l < light) { light = l; darkest = c; }
    }
    if ((there.a > 0.5) != (here.a > 0.5)) outside += 1.0;
  }

  vec3 result = color.rgb;
  float alpha = here.a;
  vec3 hair = mix(vec3(0.71, 0.71, 0.73), vec3(0.36, 0.36, 0.38), uDark);

  if (item > 1.5) {
    result = mix(result, darkest * 0.62, min(1.0, edge / 3.5) * 0.9);
  } else if (here.a > 0.5) {
    if (part < 2.5) result = mix(result, hair, min(1.0, edge / 3.5));
  }
  if (outside > 0.0) {
    result = mix(result, hair, min(1.0, outside / 3.0));
    if (here.a < 0.5) alpha = min(1.0, outside / 4.0);
  }

  if (item < 1.5) {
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
      result = here.a > 0.5 ? result * 0.8 : hair;
      alpha = 1.0;
    }
  }
  oColor = vec4(result * alpha, alpha);
}`;

export const STICKER: Shader = { vertex: VERTEX, fragment: FRAGMENT };

/** Covers the canvas. */
const PAGE = plane(2, 2);

/** Draws a scene twice at once, its colours and its part numbers, then the sticker lines on top. */
export class StickerPass {
  private readonly renderer: Renderer;
  private readonly dark: { readonly value: number };
  private width = 4;
  private height = 4;
  private rim = 8;
  private line = 1.4;

  constructor(renderer: Renderer, dark: { readonly value: number }) {
    this.renderer = renderer;
    this.dark = dark;
  }

  /** The rim and the line are given in the canvas's own pixels. */
  resize(width: number, height: number, rim: number, line: number): void {
    this.width = width;
    this.height = height;
    this.rim = rim;
    this.line = line;
  }

  render(scene: Scene, camera: Camera): void {
    const { renderer, width, height } = this;
    const { gl, canvas } = renderer;
    if (renderer.lost) return;
    const target = renderer.sheet(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT + gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    scene.draw(renderer, camera);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const { program, at } = renderer.program(STICKER);
    gl.useProgram(program);
    gl.uniform1i(at("uColor"), 0);
    gl.uniform1i(at("uId"), 1);
    gl.uniform2f(at("uTexel"), 1 / width, 1 / height);
    gl.uniform1f(at("uRim"), this.rim);
    gl.uniform1f(at("uLine"), this.line);
    gl.uniform1f(at("uDark"), this.dark.value);
    for (const [i, picture] of target.pictures.entries()) {
      gl.activeTexture(i === 0 ? gl.TEXTURE0 : gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, picture);
    }
    gl.bindVertexArray(renderer.solid(PAGE));
    gl.drawElements(gl.TRIANGLES, PAGE.corners.length, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    // A picture that is still bound cannot be drawn on in the next frame.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
