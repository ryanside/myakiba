import { afterEach, beforeEach, expect, jest, spyOn, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { useStage } from "./use-stage";
import type { Stage } from "./use-stage";
import { elapse, stopFakeTime } from "../../../../test/fake-time";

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

const move = async (near: boolean) => {
  for (const tell of watching) tell(near);
  await elapse(20);
};

let did: string[] = [];
let frames = 0;
let asleep = Promise.resolve(true);
let woken = Promise.resolve(true);
const stage: Stage & { onlySways: boolean } = {
  still: false,
  onlySways: false,
  setDark: () => {},
  resize: () => {},
  point: () => {},
  frame: () => {
    frames += 1;
  },
  sleep: async () => {
    did.push("sleep");
    await asleep;
  },
  wake: async () => {
    did.push("wake");
    await woken;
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
  jest.useFakeTimers();
  watching = [];
  did = [];
  frames = 0;
  asleep = Promise.resolve(true);
  woken = Promise.resolve(true);
  stage.onlySways = false;
  globalThis.IntersectionObserver = Sight;
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 100,
  });
});
afterEach(() => {
  cleanup();
  stopFakeTime();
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
  await elapse(1600);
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
  await elapse(300);
  await move(true);
  await elapse(1600);
  expect(did).toEqual(["open"]);
});

test("a stage that only sways draws fewer frames until the reader points or scrolls", async () => {
  let tick: FrameRequestCallback = () => {};
  const asked = spyOn(globalThis, "requestAnimationFrame").mockImplementation((next) => {
    tick = next;
    return 1;
  });
  stage.onlySways = true;
  render(<Shelf />);
  await move(true);
  await move(true);
  let now = performance.now() + 100;
  const step = () => {
    const had = frames;
    now += 8;
    tick(now);
    return frames - had;
  };
  step();
  expect([step(), step(), step(), step()]).toEqual([0, 0, 0, 1]);
  for (const input of ["pointermove", "scroll"]) {
    window.dispatchEvent(new Event(input));
    expect([input, step(), step()]).toEqual([input, 1, 0]);
  }
  asked.mockRestore();
});

test("a canvas that leaves the page while it falls asleep is not woken", async () => {
  const { promise, resolve } = Promise.withResolvers<true>();
  asleep = promise;
  const { unmount } = render(<Shelf />);
  await move(true);
  await move(false);
  await elapse(1600);
  await move(true);
  unmount();
  resolve(true);
  await elapse(20);
  expect(did).toEqual(["open", "sleep", "dispose"]);
});

test("a canvas that leaves the page while it wakes gives back what it made since", async () => {
  const { promise, resolve } = Promise.withResolvers<true>();
  woken = promise;
  const { unmount } = render(<Shelf />);
  await move(true);
  await move(false);
  await elapse(1600);
  await move(true);
  unmount();
  expect(did).toEqual(["open", "sleep", "wake", "dispose"]);
  resolve(true);
  await elapse(20);
  expect(did).toEqual(["open", "sleep", "wake", "dispose", "dispose"]);
});
