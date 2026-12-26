import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { useLater } from "./later";

const realIntersectionObserver = globalThis.IntersectionObserver;
class Near extends realIntersectionObserver {
  readonly #onChange: IntersectionObserverCallback;
  constructor(onChange: IntersectionObserverCallback) {
    super(onChange);
    this.#onChange = onChange;
  }
  override observe(target: Element) {
    if (target.closest(".far")) return;
    queueMicrotask(() =>
      this.#onChange([{ isIntersecting: true, target } as IntersectionObserverEntry], this),
    );
  }
}

beforeEach(() => {
  globalThis.IntersectionObserver = Near;
});
afterEach(() => {
  cleanup();
  globalThis.IntersectionObserver = realIntersectionObserver;
});

function Tile({ load }: { readonly load: () => Promise<{ readonly text: string }> }) {
  const { placeRef, content } = useLater(load, false);
  return <div ref={placeRef}>{content ? <b>{content.text}</b> : <i>empty</i>}</div>;
}

const frame = () =>
  act(async () => {
    await new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    });
  });

const tile = (text: string) => async () => ({ text });
const LOADS = ["one", "two", "three"].map(tile);
const shown = (page: HTMLElement) => Array.from(page.querySelectorAll("b"), (b) => b.textContent);

test("places that come near together are shown one per frame", async () => {
  const { container } = render(LOADS.map((load, i) => <Tile key={i} load={load} />));
  const steps: number[] = [];
  for (let i = 0; i < 12 && steps.at(-1) !== 3; i += 1) {
    await frame();
    steps.push(shown(container).length);
  }
  expect(shown(container)).toEqual(["one", "two", "three"]);
  const added = steps.map((count, i) => count - (steps[i - 1] ?? 0));
  expect(Math.max(...added)).toBe(1);
});

test("a place far from the reader loads nothing", async () => {
  const load = mock(tile("far"));
  const { container } = render(
    <div className="far">
      <Tile load={load} />
    </div>,
  );
  for (let i = 0; i < 6; i += 1) await frame();
  expect(load).not.toHaveBeenCalled();
  expect(shown(container)).toEqual([]);
});

test("a tile clipped by its swiping row loads when the row comes near", async () => {
  const { container } = render(
    <div className="home-swipe">
      <div className="far">
        <Tile load={tile("clipped")} />
      </div>
    </div>,
  );
  for (let i = 0; i < 6; i += 1) await frame();
  expect(shown(container)).toEqual(["clipped"]);
});

test("content that fails to load leaves its place empty and the next ones still come", async () => {
  const logged = spyOn(console, "error").mockImplementation(() => {});
  const broken = async () => {
    throw new Error("offline");
  };
  const { container } = render(
    [broken, tile("next")].map((load, i) => <Tile key={i} load={load} />),
  );
  for (let i = 0; i < 6; i += 1) await frame();
  expect(shown(container)).toEqual(["next"]);
  expect(container.querySelectorAll("i")).toHaveLength(1);
  expect(logged).toHaveBeenCalledTimes(1);
  logged.mockRestore();
});

test("content that arrives after the reader left the page does not hold up the next visit", async () => {
  const late = Promise.withResolvers<{ readonly text: string }>();
  const load = () => late.promise;
  const gone = render(<Tile load={load} />);
  await frame();
  gone.unmount();
  late.resolve({ text: "late" });
  await frame();
  const { container } = render(<Tile load={LOADS[0] ?? load} />);
  for (let i = 0; i < 6; i += 1) await frame();
  expect(shown(container)).toEqual(["one"]);
});

test("a browser without Promise.withResolvers shows its places too", async () => {
  const withResolvers = Object.getOwnPropertyDescriptor(Promise, "withResolvers");
  Reflect.deleteProperty(Promise, "withResolvers");
  try {
    const { container } = render(LOADS.map((load, i) => <Tile key={i} load={load} />));
    for (let i = 0; i < 12; i += 1) await frame();
    expect(shown(container)).toEqual(["one", "two", "three"]);
  } finally {
    if (withResolvers) Object.defineProperty(Promise, "withResolvers", withResolvers);
  }
});
