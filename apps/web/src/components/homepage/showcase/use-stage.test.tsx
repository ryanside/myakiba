import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { useStage } from "./use-stage";
import type { Stage } from "./use-stage";

const real = {
  IntersectionObserver: globalThis.IntersectionObserver,
  fonts: Object.getOwnPropertyDescriptor(document, "fonts"),
  clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth"),
};

let watching: ((isIntersecting: boolean) => void)[] = [];
class Sight extends real.IntersectionObserver {
  readonly #onChange: IntersectionObserverCallback;
  constructor(onChange: IntersectionObserverCallback) {
    super(onChange);
    this.#onChange = onChange;
  }
  override observe(target: Element) {
    watching.push((isIntersecting) =>
      this.#onChange([{ isIntersecting, target } as IntersectionObserverEntry], this),
    );
  }
}

const wait = (ms: number) =>
  act(async () => {
    await Bun.sleep(ms);
  });
const move = async (near: boolean) => {
  for (const tell of watching) tell(near);
  await wait(20);
};

let did: string[] = [];
const stage: Stage = {
  still: false,
  onlySways: false,
  setDark: () => {},
  resize: () => {},
  point: () => {},
  frame: () => {},
  sleep: async () => {
    did.push("sleep");
  },
  wake: async () => {
    did.push("wake");
  },
  dispose: () => {
    did.push("dispose");
  },
};
const open = async () => {
  did.push("open");
  return stage;
};
const before = () => {};

function Shelf() {
  const { canvasRef } = useStage(open, before);
  return <canvas ref={canvasRef} />;
}

beforeEach(() => {
  watching = [];
  did = [];
  globalThis.IntersectionObserver = Sight;
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 100,
  });
});
afterEach(() => {
  cleanup();
  globalThis.IntersectionObserver = real.IntersectionObserver;
  if (real.fonts) Object.defineProperty(document, "fonts", real.fonts);
  else Reflect.deleteProperty(document, "fonts");
  if (real.clientWidth)
    Object.defineProperty(HTMLElement.prototype, "clientWidth", real.clientWidth);
  else Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
});

test("a canvas opens when the reader nears, sleeps when they leave and is drawn again on return", async () => {
  const { container, unmount } = render(<Shelf />);
  const drawn = () => container.querySelector("canvas")?.dataset.drawn !== undefined;
  await move(false);
  expect(did).toEqual([]);

  await move(true);
  await move(true);
  expect(did).toEqual(["open"]);
  expect(drawn()).toBe(true);

  await move(false);
  await wait(1600);
  expect(did).toEqual(["open", "sleep"]);
  expect(drawn()).toBe(false);

  await move(true);
  expect(did).toEqual(["open", "sleep", "wake"]);
  expect(drawn()).toBe(true);
  unmount();
  expect(did.at(-1)).toBe("dispose");
});

test("a reader who turns back at once never puts the canvas to sleep", async () => {
  render(<Shelf />);
  await move(true);
  await move(false);
  await wait(300);
  await move(true);
  await wait(1600);
  expect(did).toEqual(["open"]);
});
