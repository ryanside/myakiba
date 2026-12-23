import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { stubResizeObserver } from "../../test/resize-observer";
import { useKeptView } from "./use-kept-view";
import { RowHeights, useWindowRows } from "./use-window-rows";

const LIST_TOP = 200;
const ROW_HEIGHT = 100;
const ESTIMATED_HEIGHT = 80;
const SKELETON_HEIGHT = 1000;
const KEYS = Array.from({ length: 1000 }, (_, index) => `row ${index}`);

const newHeights = () => new RowHeights();
const loads = new EventTarget();
let isLoaded = true;
let measuredAt: number[] = [];
let resizeObserver: ReturnType<typeof stubResizeObserver>;
let scrolls: { mockRestore: () => void }[] = [];

const finishLoading = async () => {
  await act(async () => {
    isLoaded = true;
    loads.dispatchEvent(new Event("change"));
  });
  await act(async () => resizeObserver.resize());
};
const pageHeight = () =>
  [...document.querySelectorAll<HTMLElement>("[data-height]")].reduce(
    (height, element) => height + Number(element.dataset["height"]),
    LIST_TOP,
  );
const scrollWindowTo = (y: number) => {
  document.documentElement.scrollTop = Math.max(0, Math.min(y, pageHeight() - window.innerHeight));
};

beforeEach(() => {
  isLoaded = true;
  measuredAt = [];
  resizeObserver = stubResizeObserver();
  // As a browser does, a scroll stops at the end of the page and reports itself a moment later.
  const report = () =>
    queueMicrotask(() => document.dispatchEvent(new Event("scroll", { bubbles: true })));
  scrolls = [
    spyOn(window, "scrollTo").mockImplementation((place?: ScrollToOptions | number) => {
      scrollWindowTo({ top: 0, ...(place as ScrollToOptions) }.top);
      report();
    }),
    spyOn(window, "scrollBy").mockImplementation((...by: unknown[]) => {
      scrollWindowTo(window.scrollY + Number(by[1]));
      report();
    }),
  ];
});

afterEach(() => {
  cleanup();
  resizeObserver.restore();
  for (const scroll of scrolls) scroll.mockRestore();
  document.documentElement.scrollTop = 0;
});

function Rows({ heights }: { readonly heights: RowHeights }) {
  const { rows, spaceAfter, measure, remeasure } = useWindowRows({
    keys: KEYS,
    layout: "one",
    heights,
    estimatedHeight: ESTIMATED_HEIGHT,
    topOf: listTop,
    heightIn: () => {
      // The page is as tall as what it shows now, and the browser keeps the window on it.
      scrollWindowTo(window.scrollY);
      measuredAt.push(window.scrollY);
      return ROW_HEIGHT;
    },
  });
  // The stubbed ResizeObserver does not report the rows that a scroll mounts.
  useLayoutEffect(remeasure);
  return (
    <>
      {rows.map(({ key, index, spaceBefore }) => (
        <div key={key}>
          <i data-height={spaceBefore} />
          <div ref={measure} data-index={index} data-height={ROW_HEIGHT} data-testid="row">
            {key}
          </div>
        </div>
      ))}
      <i data-height={spaceAfter} />
    </>
  );
}
const listTop = () => LIST_TOP - window.scrollY;

function List() {
  const heights = useKeptView(newHeights);
  const loaded = useSyncExternalStore(
    (onChange) => {
      loads.addEventListener("change", onChange);
      return () => loads.removeEventListener("change", onChange);
    },
    () => isLoaded,
  );
  return loaded ? <Rows heights={heights} /> : <p data-height={SKELETON_HEIGHT}>Loading</p>;
}

async function openList(history = createMemoryHistory({ initialEntries: ["/list"] })) {
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/list", component: List }),
      createRoute({ getParentRoute: () => root, path: "/one", component: () => "One" }),
    ]),
    history,
  });
  await router.load();
  await act(async () => render(<RouterProvider router={router} />));
  return { history, router };
}

const scrollByHand = async (y: number) => {
  await act(async () => {
    fireEvent.wheel(window);
    window.scrollTo({ top: y });
  });
};

/** The row at the window's top, and how far down it the window starts. */
const rowAtTop = () => {
  let bottom = LIST_TOP;
  for (const element of document.querySelectorAll<HTMLElement>("[data-height]")) {
    const top = bottom;
    bottom += Number(element.dataset["height"]);
    if (bottom > window.scrollY && element.dataset["testid"] === "row") {
      return { row: element.textContent, into: window.scrollY - top };
    }
  }
  return null;
};

/** Loads the page again on the same history entry, which forgets every row's height. */
async function reload(history: Awaited<ReturnType<typeof openList>>["history"]) {
  window.dispatchEvent(new Event("pagehide"));
  cleanup();
  document.documentElement.scrollTop = 0;
  measuredAt = [];
  isLoaded = false;
  await openList(history);
  await screen.findByText("Loading");
  await act(async () => resizeObserver.resize());
}

test.each([350, 5000, 40_000])(
  "a list reloaded at %d px measures its first row at its place and shows the same row",
  async (y) => {
    const { history } = await openList();
    await scrollByHand(y);
    const before = rowAtTop();
    expect(before).not.toBeNull();

    await reload(history);
    await finishLoading();
    // Rows measured while the window is elsewhere would move the page by each one's difference.
    expect(Math.abs((measuredAt[0] ?? 0) - y)).toBeLessThan(y * 0.25);
    expect(rowAtTop()).toEqual(before);
  },
);

test("the router's own scroll to the old pixel does not move a list that shows already", async () => {
  const { history } = await openList();
  await scrollByHand(5000);
  const before = rowAtTop();
  await reload(history);
  await finishLoading();
  await act(async () => window.scrollTo({ top: 5000 }));
  expect(rowAtTop()).toEqual(before);
});

test("Back to a list whose rows load again comes back to the same row", async () => {
  const { history, router } = await openList();
  await scrollByHand(5000);
  // The list settles its rows once the scroll has ended.
  await act(async () => Bun.sleep(200));
  const before = rowAtTop();
  const y = window.scrollY;
  await act(async () => router.history.push("/one"));
  await screen.findByText("One");
  isLoaded = false;
  measuredAt = [];
  await act(async () => history.back());
  await screen.findByText("Loading");
  await act(async () => resizeObserver.resize());
  await finishLoading();
  expect(measuredAt[0]).toBe(y);
  expect(rowAtTop()).toEqual(before);
});

test.each(["wheel", "touchstart", "pointerdown", "keydown"])(
  "a %s while the list loads keeps the collector's own place",
  async (type) => {
    const { history } = await openList();
    await scrollByHand(40_000);
    await reload(history);
    fireEvent(window, new Event(type));
    window.scrollTo({ top: 120 });
    await finishLoading();
    expect(window.scrollY).toBe(120);
  },
);
