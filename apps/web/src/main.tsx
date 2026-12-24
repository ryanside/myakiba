import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/orbitron/index.css";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { startTransition } from "react";
import type { ReactNode } from "react";
import ReactDOM from "react-dom/client";
import { noteEntrance } from "@/components/homepage/entrance";
import { firstDrawn } from "@/components/homepage/showcase/use-stage";
import { reportDefect } from "@/lib/as-panic";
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

// The router starts with the homepage alone, named as `routeTree.gen.ts` names it. The rest of the app is
// more than the homepage itself, so a visitor of the homepage does not wait for it.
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
 * Keeps the place of a reader who scrolled the markup. Safari lays the first render out shorter for a moment,
 * and would move a reader near the page's end up. The router forgets any scroll from before its first render,
 * and would open the page at its top on a reload or on the way back.
 */
function keepPlace() {
  const { style, scrollHeight } = document.body;
  style.minHeight = `${scrollHeight}px`;
  const stop = router.subscribe("onRendered", () => {
    stop();
    if (window.scrollY > 0) document.dispatchEvent(new Event("scroll"));
    requestAnimationFrame(() => requestAnimationFrame(() => (style.minHeight = "")));
  });
}

/** Once the homepage's shelf stands, or 6 s without it, and its demos have had a start on the network. */
async function afterFirstScreen() {
  await Promise.race([firstDrawn, pause(6000)]);
  // A stylesheet that does not come is asked for again with the pages, which report it.
  await Promise.allSettled([appStyles(), pause(1500)]);
}

const pause = (ms: number) =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

if (router.history.location.pathname === "/") {
  // The homepage arrives with its markup already in place. Its route loads first, so the first render
  // replaces that markup in one step.
  await router.load();
  void noteEntrance();
  // The router would send a reader who scrolls the markup already back to its top. Only a page that is opened
  // again has a place to go back to.
  const [visit] = performance.getEntriesByType("navigation");
  const isNew = visit instanceof PerformanceNavigationTiming && visit.type === "navigate";
  if (isNew || window.scrollY > 0) router._scroll.next = false;
  keepPlace();
  startTransition(() => render());
  await afterFirstScreen();
  // A click asks again, so a failure here loses nothing.
  await loadPages().catch(reportDefect);
} else {
  await loadPages();
}
