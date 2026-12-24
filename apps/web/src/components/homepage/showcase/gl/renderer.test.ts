import { expect, test } from "bun:test";
import { Renderer } from "./renderer";

/** Browsers refuse to restore a context until the event that tells of its loss is over. */
function losable() {
  const canvas = document.createElement("canvas");
  let over = false;
  const tell = (event: string) => canvas.dispatchEvent(new Event(event, { cancelable: true }));
  const loss = {
    loseContext: () => {
      queueMicrotask(async () => {
        over = false;
        tell("webglcontextlost");
        for (let i = 0; i < 20; i += 1) await Promise.resolve();
        over = true;
      });
    },
    restoreContext: () => {
      if (over) queueMicrotask(() => tell("webglcontextrestored"));
    },
  };
  Object.defineProperty(canvas, "getContext", { value: () => ({ getExtension: () => loss }) });
  return new Renderer(canvas);
}

test("a canvas woken as soon as it sleeps gets its context back", async () => {
  const renderer = losable();
  await renderer.sleep();
  expect(renderer.lost).toBe(true);
  await Promise.race([renderer.wake(), Bun.sleep(100)]);
  expect(renderer.lost).toBe(false);
});
