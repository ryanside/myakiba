import { expect, test } from "bun:test";
import { Group } from "./group";
import { Mesh } from "./mesh";
import { Renderer } from "./renderer";
import { Scene } from "./scene";
import { plane } from "./solids";

test("a scene stops sending its solids once its renderer is disposed", async () => {
  let sent = 0;
  const canvas = document.createElement("canvas");
  const gl = new Proxy({} as WebGL2RenderingContext, {
    get: (_, name) => () => {
      if (name === "createVertexArray") {
        sent += 1;
        renderer.dispose();
      }
      return name === "getExtension" ? null : {};
    },
  });
  Object.defineProperty(canvas, "getContext", { value: () => gl });
  const renderer: Renderer = new Renderer(canvas);
  const root = new Group();
  const finish = {
    order: 0,
    shader: { vertex: "", fragment: "" },
    coat: { paint: 1, height: 1, inverse: root.world, dark: { value: 0 } },
    values: new Float32Array(),
    part: 1,
    bothSides: false,
  };
  root.add(new Mesh(plane(1, 1), finish));
  root.add(new Mesh(plane(1, 1), finish));
  const scene = new Scene(root);
  scene.gather();
  await scene.preload(renderer);
  expect(sent).toBe(1);
});
