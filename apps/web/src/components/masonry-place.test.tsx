import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Result } from "better-result";
import { useSyncExternalStore } from "react";
import { rootedRead } from "@/data/client";
import type { ApiFailure } from "@/data/api";
import { useKeptView } from "@/hooks/use-kept-view";
import { RowHeights } from "@/hooks/use-window-rows";
import { stubResizeObserver } from "../../test/resize-observer";
import { MasonryTiles } from "./ordered-tiles";

const LIST_TOP = 200;
const SKELETON_HEIGHT = 1000;
const TILE_WIDTH = 100;
const GAP = { x: 8, y: 8 };
/** Three columns. */
const GALLERY_WIDTH = 3 * TILE_WIDTH + 2 * GAP.x;
const ESTIMATED_HEIGHT = 200;
const IDS = Array.from({ length: 2000 }, (_, index) => `${index}`);
/** From 100 to 499 px, in no order. */
const heightOf = (id: string): number => 100 + (((Number(id) * 1597 + 511) % 3989) % 400);

const read = rootedRead("orders", {
  key: (id: string) => ["orders", "row", id] as const,
  load: async (id): Promise<Result<string, ApiFailure>> => Result.ok(id),
});
const loads = new EventTarget();
let isLoaded = true;
let galleryWidth = GALLERY_WIDTH;
let resizeObserver: ReturnType<typeof stubResizeObserver>;
let stubs: { mockRestore: () => void }[] = [];

const pageHeight = () =>
  LIST_TOP +
  Number.parseFloat(
    document.querySelector<HTMLElement>("[data-page] > *")?.style.height ?? `${SKELETON_HEIGHT}`,
  );
const scrollWindowTo = (y: number) => {
  document.documentElement.scrollTop = Math.max(0, Math.min(y, pageHeight() - window.innerHeight));
  // As a browser does, a scroll reports itself a moment later.
  queueMicrotask(() => document.dispatchEvent(new Event("scroll", { bubbles: true })));
};

beforeEach(() => {
  isLoaded = true;
  galleryWidth = GALLERY_WIDTH;
  resizeObserver = stubResizeObserver({ namesElements: true });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => galleryWidth,
  });
  stubs = [
    spyOn(window, "scrollTo").mockImplementation((place?: ScrollToOptions | number) => {
      scrollWindowTo({ top: 0, ...(place as ScrollToOptions) }.top);
    }),
    spyOn(window, "scrollBy").mockImplementation((...by: unknown[]) => {
      scrollWindowTo(window.scrollY + Number(by[1]));
    }),
    spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function rect(
      this: HTMLElement,
    ) {
      const id = this.dataset["tile"];
      const top = LIST_TOP - window.scrollY + Number.parseFloat(this.style.top || "0");
      if (id === undefined) return new DOMRect(0, top, GALLERY_WIDTH, 0);
      const height = this.textContent === "" ? ESTIMATED_HEIGHT : heightOf(id);
      return new DOMRect(Number.parseFloat(this.style.left), top, TILE_WIDTH, height);
    }),
  ];
});

afterEach(() => {
  cleanup();
  resizeObserver.restore();
  for (const stub of stubs) stub.mockRestore();
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  document.documentElement.scrollTop = 0;
});

const newHeights = () => new RowHeights();

function Gallery() {
  const heights = useKeptView(newHeights);
  const loaded = useSyncExternalStore(
    (onChange) => {
      loads.addEventListener("change", onChange);
      return () => loads.removeEventListener("change", onChange);
    },
    () => isLoaded,
  );
  if (!loaded) return <p>Loading</p>;
  return (
    <div data-page>
      <MasonryTiles
        ids={IDS}
        read={read}
        heights={heights}
        tileWidth={TILE_WIDTH}
        gap={GAP}
        estimateTileHeight={() => ESTIMATED_HEIGHT}
        renderTile={(id) => id}
        skeleton={null}
        failure="Failed"
      />
    </div>
  );
}

/** Lets rows load, tiles report their heights and frames pass until the page stands still. */
async function settle(turns = 12): Promise<void> {
  await act(async () => {
    await Bun.sleep(5);
    resizeObserver.resize();
  });
  if (turns > 1) await settle(turns - 1);
}

async function openGallery(history = createMemoryHistory({ initialEntries: ["/gallery"] })) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/gallery", component: Gallery }),
    ]),
    history,
  });
  await router.load();
  await act(async () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  return history;
}

async function openAt(y: number) {
  const history = await openGallery();
  await settle();
  await act(async () => {
    fireEvent.wheel(window);
    window.scrollTo({ top: y });
  });
  await settle();
  return history;
}

/** Loads the page again on the same history entry, up to its skeleton. */
async function reload(history: Awaited<ReturnType<typeof openGallery>>) {
  window.dispatchEvent(new Event("pagehide"));
  cleanup();
  document.documentElement.scrollTop = 0;
  isLoaded = false;
  await openGallery(history);
}

async function finishLoading() {
  await act(async () => {
    isLoaded = true;
    loads.dispatchEvent(new Event("change"));
  });
  await settle();
}

/** The first column's tile at the window's top, and where it starts in the window. */
const tileAtTop = () => {
  const tiles = [...document.querySelectorAll<HTMLElement>("[data-tile]")].map((tile) => ({
    id: tile.dataset["tile"],
    box: tile.getBoundingClientRect(),
  }));
  const first = tiles
    .filter(({ box }) => box.left === 0 && box.bottom > 0)
    .toSorted((a, b) => a.box.top - b.box.top)[0];
  return first && { id: first.id, top: Math.round(first.box.top) };
};

test.each([700, 1500, 5000, 40_000])(
  "a masonry gallery reloaded at %d px shows the same tile at the window's top",
  async (y) => {
    const history = await openAt(y);
    const before = tileAtTop();
    expect(before).toBeDefined();
    await reload(history);
    await finishLoading();
    expect(tileAtTop()).toEqual(before);
  },
);

test.each(["wheel", "touchstart", "pointerdown", "keydown"])(
  "a %s while a masonry gallery loads keeps the collector's own place",
  async (type) => {
    const history = await openAt(40_000);
    await reload(history);
    fireEvent(window, new Event(type));
    window.scrollTo({ top: 120 });
    await finishLoading();
    expect(window.scrollY).toBe(120);
  },
);

test("a masonry gallery that shows before its stylesheet applies comes back to the same tile after", async () => {
  const history = await openAt(5000);
  const before = tileAtTop();
  await reload(history);
  galleryWidth = GALLERY_WIDTH * 2;
  await finishLoading();
  galleryWidth = GALLERY_WIDTH;
  await settle();
  expect(tileAtTop()).toEqual(before);
});

test.each([500, 650, 800, 900, 1000, 1200, 1500, 2000, 3000, 5000])(
  "after a reload at %d px, a scroll to the page's top ends there",
  async (y) => {
    const history = await openAt(y);
    await reload(history);
    await finishLoading();
    await act(async () => {
      fireEvent.wheel(window);
      window.scrollTo({ top: 0 });
    });
    await settle();
    expect(window.scrollY).toBe(0);
    const tops = [...document.querySelectorAll<HTMLElement>("[data-tile]")].slice(0, 3);
    expect(tops.map((tile) => tile.style.top)).toEqual(["0px", "0px", "0px"]);
  },
);
