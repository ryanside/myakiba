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
import { stubResizeObserver } from "../../test/resize-observer";
import { useKeptView } from "./use-kept-view";

const createView = () => ({});
let pageHeight = 0;
let resizeObserver: ReturnType<typeof stubResizeObserver>;
let scrollTo: { mockRestore: () => void };

const setScroll = (y: number) => {
  document.documentElement.scrollTop = y;
};

beforeEach(() => {
  resizeObserver = stubResizeObserver();
  // As a browser does, a scroll stops at the end of the page.
  scrollTo = spyOn(window, "scrollTo").mockImplementation((place?: ScrollToOptions | number) => {
    const { top } = { top: 0, ...(place as ScrollToOptions) };
    setScroll(Math.min(top, pageHeight - window.innerHeight));
    document.dispatchEvent(new Event("scroll"));
  });
});

afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  resizeObserver.restore();
  setScroll(0);
});

const growTo = (height: number) => {
  pageHeight = height;
  resizeObserver.resize();
};

function List() {
  useKeptView(createView);
  return "List";
}

/** Opens a list, scrolls it to 3,000 px, leaves, and comes back while the list is still short. */
async function comeBackToAShortPage() {
  pageHeight = 50_000;
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/list", component: List }),
      createRoute({ getParentRoute: () => root, path: "/one", component: () => "One" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/list"] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  await screen.findByText("List");
  growTo(50_000);
  const scrollOnFirstVisit = window.scrollY;
  window.scrollTo({ top: 3000 });
  await act(async () => router.history.push("/one"));
  await screen.findByText("One");
  pageHeight = window.innerHeight + 150;
  await act(async () => router.history.back());
  await screen.findByText("List");
  growTo(pageHeight);
  return { scrollOnFirstVisit };
}

test("a list that is still short when its page opens comes back to its place as it grows", async () => {
  const { scrollOnFirstVisit } = await comeBackToAShortPage();
  expect(scrollOnFirstVisit).toBe(0);
  expect(window.scrollY).toBe(150);

  // The page is one window high for a moment while the rows replace the skeleton.
  setScroll(0);
  growTo(window.innerHeight);
  growTo(50_000);
  expect(window.scrollY).toBe(3000);

  window.scrollTo({ top: 500 });
  growTo(60_000);
  expect(window.scrollY).toBe(500);
});

test.each(["wheel", "touchstart", "pointerdown", "keydown"])(
  "a %s while the list is still short keeps the collector's own place",
  async (type) => {
    await comeBackToAShortPage();
    fireEvent(window, new Event(type));
    window.scrollTo({ top: 20 });
    growTo(50_000);
    expect(window.scrollY).toBe(20);
  },
);
