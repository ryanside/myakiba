import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { stubResizeObserver } from "../../../../test/resize-observer";
import { Stage } from "./stage";
import type { Script } from "./act";
import type { Point } from "./measure";

// What a playing demo may cost the page. A hit test restyles every element of
// its stage twice, and a stage off screen that keeps its layers slows each
// frame the others draw.

type Box = { readonly left: number; readonly top: number; readonly size: number };

// happy-dom has no layout, so each element says where its box is.
const boxes = new Map<string, Box>();
spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
  const { left, top, size } = boxes.get(this.id || this.className) ?? { left: 0, top: 0, size: 0 };
  return new DOMRect(left, top, size, size);
});

let hitTests = 0;
Object.defineProperty(document, "elementsFromPoint", {
  configurable: true,
  value: (x: number, y: number) => {
    hitTests++;
    return [...document.querySelectorAll(".ss-stage [id]")]
      .filter(({ id }) => {
        const { left, top, size } = boxes.get(id) ?? { left: 0, top: 0, size: 0 };
        return x >= left && x <= left + size && y >= top && y <= top + size;
      })
      .toReversed();
  },
});

Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { status: "loaded", ready: Promise.resolve() },
});

const realIntersectionObserver = globalThis.IntersectionObserver;
let onScreen = true;
class Seen extends realIntersectionObserver {
  readonly #onChange: IntersectionObserverCallback;
  constructor(onChange: IntersectionObserverCallback) {
    super(onChange);
    this.#onChange = onChange;
  }
  override observe(target: Element) {
    const entry = { isIntersecting: onScreen, target } as IntersectionObserverEntry;
    this.#onChange([entry], this);
  }
}

let resizeObserver: ReturnType<typeof stubResizeObserver>;

beforeEach(() => {
  boxes.clear();
  boxes.set("marked", { left: 100, top: 100, size: 40 });
  boxes.set("child", { left: 130, top: 130, size: 60 });
  boxes.set("beside", { left: 300, top: 100, size: 40 });
  onScreen = true;
  globalThis.IntersectionObserver = Seen;
  resizeObserver = stubResizeObserver();
});
afterEach(() => {
  cleanup();
  globalThis.IntersectionObserver = realIntersectionObserver;
  resizeObserver.restore();
});
afterAll(() => {
  mock.restore();
  Reflect.deleteProperty(document, "elementsFromPoint");
});

/** A stage with one marked element, and a hand on its cursor. */
async function renderStage() {
  let place: (to: Point) => Promise<void> = async () => {};
  const script: Script<{ readonly at: number }> = async (stage) => {
    place = (to) => stage.moveCursor(to, { duration: 1 });
    await stage.wait(60_000);
  };
  const { container } = render(
    <Stage
      width={400}
      height={300}
      initial={{ at: 0 }}
      script={script}
      cursor={{ at: { x: 0, y: 0 } }}
    >
      {() => (
        <>
          {/* happy-dom computes no opacity, and the hit test skips what is see-through */}
          <style>{".ss-stage, .ss-stage * { opacity: 1; }"}</style>
          <p id="beside">Beside</p>
          <p id="marked" data-cursor="hand">
            <span id="child">Child</span>
          </p>
        </>
      )}
    </Stage>,
  );
  const stage = container.querySelector(".ss-stage");
  const cursor = container.querySelector<HTMLElement>(".ss-cursor");
  if (!stage || !cursor) throw new Error("The stage did not render");
  return {
    stage,
    kindAt: async (point: Point) => {
      hitTests = 0;
      await act(async () => place(point));
      return { kind: cursor.dataset.kind, hitTests };
    },
  };
}

describe("a demo's cursor", () => {
  test("reads as a hand on a marked element, and on a child that sticks out of it", async () => {
    const { kindAt } = await renderStage();
    expect(await kindAt({ x: 110, y: 110 })).toMatchObject({ kind: "hand" });
    expect(await kindAt({ x: 320, y: 120 })).toMatchObject({ kind: "pointer" });
    expect(await kindAt({ x: 180, y: 180 })).toMatchObject({ kind: "hand" });
  });

  test("runs no hit test away from every marked element", async () => {
    const { kindAt } = await renderStage();
    expect(await kindAt({ x: 320, y: 120 })).toEqual({ kind: "pointer", hitTests: 0 });
    expect(await kindAt({ x: 20, y: 250 })).toEqual({ kind: "pointer", hitTests: 0 });
  });
});

describe("a stage off screen", () => {
  test("gives up its layers far away, and has them back in the scroll that nears it", async () => {
    onScreen = false;
    boxes.set("ss-fit", { left: 0, top: innerHeight * 2, size: 300 });
    const { stage } = await renderStage();
    expect(stage.matches("[data-offscreen][data-far]")).toBe(true);

    boxes.set("ss-fit", { left: 0, top: innerHeight * 1.2, size: 300 });
    window.dispatchEvent(new Event("scroll"));
    expect(stage.matches("[data-offscreen]:not([data-far])")).toBe(true);
  });

  test("gives up its layers when a hidden demo is shown far away, with no scroll", async () => {
    onScreen = false;
    const { stage } = await renderStage();
    expect(stage.matches("[data-far]")).toBe(false);

    boxes.set("ss-fit", { left: 0, top: innerHeight * 2, size: 300 });
    await act(async () => resizeObserver.resize());
    expect(stage.matches("[data-offscreen][data-far]")).toBe(true);
  });
});
