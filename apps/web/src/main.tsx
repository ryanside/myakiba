import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { startTransition } from "react";
import type { ReactNode } from "react";
import ReactDOM from "react-dom/client";
import { noteEntrance } from "@/components/homepage/entrance";
import { appStyles } from "@/lib/app-styles";
import { addPagesLate } from "@/lib/late-pages";
import { loadFontIfPossible } from "@/lib/load-font";
import { startScrollFadeFallback } from "@/lib/scroll-fade";
import "./fonts/fonts.css";
import { routerOptions } from "./router-options";
import { Route as rootRoute } from "./routes/__root";
import { Route as indexRoute } from "./routes/index";

const rootElement = document.querySelector("#app");

if (!rootElement) {
  throw new Error("Root element not found");
}

const root = ReactDOM.createRoot(rootElement);
const isPrerendered = Object.hasOwn(document.documentElement.dataset, "firstView");
const render = (runtime?: ReactNode) =>
  root.render(
    <>
      <RouterProvider router={router} />
      {runtime}
    </>,
  );

const homepage = indexRoute.update({
  id: "/",
  path: "/",
  getParentRoute: () => rootRoute,
} as never);
const router = createRouter({
  ...routerOptions,
  routeTree: rootRoute.addChildren([homepage]) as AnyRoute,
});

async function stylesUnlessTheyFail() {
  await Promise.allSettled([appStyles()]);
}

const loadPages = addPagesLate(router, async () => {
  const [{ addPages, PagesRuntime }] = await Promise.all([
    import("./pages"),
    isPrerendered ? appStyles() : stylesUnlessTheyFail(),
  ]);
  addPages(router);
  render(
    <PagesRuntime router={router}>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </PagesRuntime>,
  );
});

function startFonts() {
  void loadFontIfPossible('1em "Inter Variable"');
  if (window.location.pathname !== "/") void loadFontIfPossible('1em "Orbitron Variable"');
}

function keepFirstRenderFromScrollingToTop() {
  router._scroll.next = false;
}

function tellRouterOfEarlierScroll() {
  if (window.scrollY > 0) document.dispatchEvent(new Event("scroll"));
}

function holdPageHeightUntilPainted() {
  const { style, scrollHeight } = document.body;
  style.minHeight = `${scrollHeight}px`;
  const stop = router.subscribe("onRendered", () => {
    stop();
    tellRouterOfEarlierScroll();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        style.minHeight = "";
        document.documentElement.dataset.takenOver = "";
      }),
    );
  });
}

async function openHomepage() {
  await Promise.all([router.load(), isPrerendered ? undefined : stylesUnlessTheyFail()]);
  void noteEntrance();
  const [visit] = performance.getEntriesByType("navigation");
  const isNew = visit instanceof PerformanceNavigationTiming && visit.type === "navigate";
  if (isNew || window.scrollY > 0) keepFirstRenderFromScrollingToTop();
  holdPageHeightUntilPainted();
  startTransition(() => render());
}

startFonts();
startScrollFadeFallback();
await (router.history.location.pathname === "/" ? openHomepage() : loadPages());
