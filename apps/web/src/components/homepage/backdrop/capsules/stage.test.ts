import { afterEach, expect, test } from "bun:test";
import { runStage } from "./stage";

const RealObserver = globalThis.IntersectionObserver;
let watching: { readonly tell: (seen: readonly boolean[]) => void }[] = [];

class FakeObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [];
  readonly takeRecords = () => [];
  readonly unobserve = () => {};
  readonly disconnect = () => {};
  #target: Element | null = null;

  constructor(hear: IntersectionObserverCallback) {
    const tell = (seen: readonly boolean[]) => {
      const target = this.#target;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const places = { boundingClientRect: rect, intersectionRect: rect, rootBounds: null };
      const entries = seen.map((isIntersecting, time) => ({
        ...places,
        isIntersecting,
        intersectionRatio: Number(isIntersecting),
        target,
        time,
      }));
      hear(entries, this);
    };
    watching.push({ tell });
  }

  observe(target: Element) {
    this.#target = target;
  }
}

afterEach(() => {
  globalThis.IntersectionObserver = RealObserver;
  watching = [];
});

test("the heap is laid out after a jump that reports the section away and near at once", () => {
  globalThis.IntersectionObserver = FakeObserver;
  const section = document.createElement("section");
  Object.defineProperties(section, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const canvas = document.createElement("canvas");
  section.append(canvas);
  const stop = runStage(canvas, section, true, () => []);

  for (const { tell } of watching) tell([false, true]);

  expect(canvas.style.width).toBe("800px");
  stop();
});
