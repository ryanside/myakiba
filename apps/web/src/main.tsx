import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/orbitron/index.css";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { startTransition } from "react";
import type { ReactNode } from "react";
import ReactDOM from "react-dom/client";
import { noteEntrance } from "@/components/homepage/entrance";
import { appStyles } from "@/lib/app-styles";
import { addPagesLate } from "@/lib/late-pages";
import { loadFont } from "@/lib/load-font";
import { startScrollFadeFallback } from "@/lib/scroll-fade";
import { routerOptions } from "./router-options";
import { Route as rootRoute } from "./routes/__root";
import { Route as indexRoute } from "./routes/index";

// Browsers lay text out in a fallback face until its webfont arrives, then move it. Starting
// Inter here, before the first route renders, lets the first layout use it.
void loadFont('1em "Inter Variable"');
// Every signed-in page sets labels in Orbitron. The homepage loads it once its first view is up.
if (window.location.pathname !== "/") void loadFont('1em "Orbitron Variable"');
startScrollFadeFallback();

const rootElement = document.querySelector("#app");

if (!rootElement) {
  throw new Error("Root element not found");
}

const root = ReactDOM.createRoot(rootElement);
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

const loadPages = addPagesLate(router, async () => {
  const [{ addPages, PagesRuntime }] = await Promise.all([import("./pages"), appStyles()]);
  addPages(router);
  render(
    <PagesRuntime router={router}>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </PagesRuntime>,
  );
});

/**
 * Safari lays the first render out shorter for a moment, and would move a reader near the page's end up. The
 * router forgets any scroll from before its first render, and would open the page at its top on a reload or on
 * the way back.
 */
function keepPlace() {
  const { style, scrollHeight } = document.body;
  style.minHeight = `${scrollHeight}px`;
  const stop = router.subscribe("onRendered", () => {
    stop();
    if (window.scrollY > 0) document.dispatchEvent(new Event("scroll"));
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        style.minHeight = "";
        document.documentElement.dataset.takenOver = "";
      }),
    );
  });
}

if (router.history.location.pathname === "/") {
  await router.load();
  void noteEntrance();
  // The router would send a reader who scrolls the markup already back to its top. Only a page that is opened
  // again has a place to go back to.
  const [visit] = performance.getEntriesByType("navigation");
  const isNew = visit instanceof PerformanceNavigationTiming && visit.type === "navigate";
  if (isNew || window.scrollY > 0) router._scroll.next = false;
  keepPlace();
  startTransition(() => render());
} else {
  await loadPages();
}
