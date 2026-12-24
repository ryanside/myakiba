import { breathe } from "./breathe";
import type { Solid } from "./solids";

export type Picture = {
  /** The renderer empties a canvas once it is sent, so each call must make a new one. */
  readonly source: () => HTMLCanvasElement | ImageBitmap;
  readonly flip: boolean;
};

export type Shader = { readonly vertex: string; readonly fragment: string };

type Program = {
  readonly program: WebGLProgram;
  readonly at: (name: string) => WebGLUniformLocation | null;
};

type Layer = { readonly frame: WebGLFramebuffer; readonly picture: WebGLTexture };

type Target = {
  readonly width: number;
  readonly height: number;
  readonly frame: WebGLFramebuffer;
  readonly pictures: readonly [WebGLTexture, WebGLTexture];
  readonly depth: WebGLRenderbuffer;
  readonly across: number;
  readonly down: number;
  readonly tiles: readonly [Layer, Layer];
};

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  lost = false;
  disposed = false;
  /** A lost context empties the canvas, so what was drawn before the last one is gone. */
  losses = 0;
  private readonly programs = new Map<Shader, Program>();
  private readonly solids = new Map<Solid, WebGLVertexArrayObject>();
  private readonly buffers: WebGLBuffer[] = [];
  private readonly pictures = new Map<Picture, WebGLTexture>();
  private target: Target | undefined;
  private readonly loss: WEBGL_lose_context | null;

  constructor(canvas: HTMLCanvasElement, powerPreference: WebGLPowerPreference = "default") {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference,
    });
    if (gl === null) throw new Error("This browser has no WebGL 2");
    this.canvas = canvas;
    this.gl = gl;
    // A lost context does not hand this out.
    this.loss = gl.getExtension("WEBGL_lose_context");
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.lost = true;
    this.losses += 1;
  };

  private readonly onRestored = () => {
    this.forget();
    this.lost = false;
  };

  private turned(event: "webglcontextlost" | "webglcontextrestored"): Promise<void> {
    return new Promise((resolve) => {
      // A browser refuses to restore a context while it still tells of the loss.
      this.canvas.addEventListener(event, () => setTimeout(resolve, 0), { once: true });
    });
  }

  async sleep(): Promise<void> {
    if (this.lost || this.loss === null) return;
    const lost = this.turned("webglcontextlost");
    this.loss.loseContext();
    await lost;
  }

  async wake(): Promise<void> {
    if (!this.lost || this.loss === null) return;
    const restored = this.turned("webglcontextrestored");
    this.loss.restoreContext();
    await restored;
  }

  private forget(): void {
    this.programs.clear();
    this.solids.clear();
    this.buffers.length = 0;
    this.pictures.clear();
    this.target = undefined;
  }

  program(shader: Shader): Program {
    const known = this.programs.get(shader);
    if (known) return known;
    const { gl } = this;
    const program = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, shader.vertex],
      [gl.FRAGMENT_SHADER, shader.fragment],
    ] as const) {
      const part = gl.createShader(kind);
      if (part === null) continue;
      gl.shaderSource(part, HEAD + source);
      gl.compileShader(part);
      gl.attachShader(program, part);
      gl.deleteShader(part);
    }
    gl.linkProgram(program);
    const places = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      let place = places.get(name);
      if (place === undefined) {
        place = gl.getUniformLocation(program, name);
        places.set(name, place);
      }
      return place;
    };
    const made = { program, at };
    this.programs.set(shader, made);
    return made;
  }

  make(shaders: readonly Shader[]): void {
    for (const shader of shaders) this.program(shader);
  }

  async ready(): Promise<void> {
    const { gl } = this;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const pending = (program: WebGLProgram) =>
      parallel !== null &&
      gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === false;
    for (const { program } of this.programs.values()) {
      while (pending(program))
        await new Promise((resolve) => {
          setTimeout(resolve, 10);
        });
      await breathe();
      if (gl.getProgramParameter(program, gl.LINK_STATUS) === false && !gl.isContextLost())
        throw new Error(`A shader does not work here: ${gl.getProgramInfoLog(program)}`);
    }
  }

  solid(solid: Solid): WebGLVertexArrayObject {
    const known = this.solids.get(solid);
    if (known) return known;
    const { gl } = this;
    const made = gl.createVertexArray();
    gl.bindVertexArray(made);
    const send = (kind: GLenum, data: Float32Array | Uint16Array | Uint32Array) => {
      const buffer = gl.createBuffer();
      this.buffers.push(buffer);
      gl.bindBuffer(kind, buffer);
      gl.bufferData(kind, data, gl.STATIC_DRAW);
    };
    for (const [place, size, data] of [
      [0, 3, solid.spots],
      [1, 3, solid.slants],
      [2, 2, solid.places],
    ] as const) {
      send(gl.ARRAY_BUFFER, data);
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0);
    }
    send(gl.ELEMENT_ARRAY_BUFFER, solid.corners);
    gl.bindVertexArray(null);
    this.solids.set(solid, made);
    return made;
  }

  picture(picture: Picture): WebGLTexture {
    const known = this.pictures.get(picture);
    if (known) return known;
    const { gl } = this;
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, picture.flip);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const source = picture.source();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    // An empty canvas gives its memory back now, not when the page next clears its waste.
    if (source instanceof HTMLCanvasElement) source.width = 0;
    gl.generateMipmap(gl.TEXTURE_2D);
    this.sample(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    const slanted = gl.getExtension("EXT_texture_filter_anisotropic");
    if (slanted) {
      const most = Number(gl.getParameter(slanted.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
      gl.texParameterf(gl.TEXTURE_2D, slanted.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, most));
    }
    this.pictures.set(picture, made);
    return made;
  }

  private sample(small: GLenum, large: GLenum): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, large);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  sheet(width: number, height: number, tile: number): Target {
    if (this.target?.width === width && this.target.height === height) return this.target;
    this.dropTarget();
    const { gl } = this;
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const picture = (place: GLenum, kind: GLenum = gl.RGBA8, wide = width, tall = height) => {
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texStorage2D(gl.TEXTURE_2D, 1, kind, wide, tall);
      this.sample(gl.NEAREST, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, place, gl.TEXTURE_2D, made, 0);
      return made;
    };
    const pictures = [
      picture(gl.COLOR_ATTACHMENT0),
      picture(gl.COLOR_ATTACHMENT1, gl.RG8),
    ] as const;
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const across = Math.ceil(width / tile);
    const down = Math.ceil(height / tile);
    const layer = (): Layer => {
      const made = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, made);
      return { frame: made, picture: picture(gl.COLOR_ATTACHMENT0, gl.R8, across, down) };
    };
    const tiles = [layer(), layer()] as const;
    this.target = { width, height, frame, pictures, depth, across, down, tiles };
    return this.target;
  }

  private dropTarget(): void {
    const { gl, target } = this;
    if (!target) return;
    gl.deleteFramebuffer(target.frame);
    gl.deleteRenderbuffer(target.depth);
    for (const picture of target.pictures) gl.deleteTexture(picture);
    for (const { frame, picture } of target.tiles) {
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(picture);
    }
    this.target = undefined;
  }

  dispose(): void {
    this.disposed = true;
    const { gl, canvas } = this;
    canvas.removeEventListener("webglcontextlost", this.onLost);
    canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.dropTarget();
    for (const { program } of this.programs.values()) gl.deleteProgram(program);
    for (const solid of this.solids.values()) gl.deleteVertexArray(solid);
    for (const buffer of this.buffers) gl.deleteBuffer(buffer);
    for (const picture of this.pictures.values()) gl.deleteTexture(picture);
    this.forget();
  }
}
