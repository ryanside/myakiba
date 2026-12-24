import { expect, test } from "bun:test";
import { StickerPass } from "./composite";
import { Camera } from "./gl/camera";
import { Renderer } from "./gl/renderer";
import { Scene } from "./gl/scene";
import { Group } from "./gl/group";

function drawnOn() {
  let draws = 0;
  const gl = new Proxy({} as WebGL2RenderingContext, {
    get: (_, name) => {
      if (name === "getExtension") return () => null;
      return () => {
        if (name === "drawElements") draws += 1;
        return {};
      };
    },
  });
  const canvas = document.createElement("canvas");
  Object.defineProperty(canvas, "getContext", { value: () => gl });
  const pass = new StickerPass(new Renderer(canvas), { value: 0 });
  const scene = new Scene(new Group());
  const camera = new Camera(30);
  return {
    canvas,
    frame: (...pose: readonly number[]) => {
      draws = 0;
      pass.renderIfMoved(scene, camera, pose);
      return draws > 0;
    },
  };
}

test("a frame draws only when something moved", () => {
  const { frame } = drawnOn();
  expect(frame(1)).toBe(true);
  expect(frame(1)).toBe(false);
  expect(frame(2)).toBe(true);
});

test("a canvas emptied between two frames draws again, though nothing moved", () => {
  const { canvas, frame } = drawnOn();
  frame(1);
  canvas.dispatchEvent(new Event("webglcontextlost"));
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(frame(1)).toBe(true);
});
