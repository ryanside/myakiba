import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { prerender } from "react-dom/static.edge";
import { HomePage } from "@/components/homepage/home-page";

/** The homepage's markup as `browser` gets it, for the file the server sends before any script has run. */
export async function renderHome(browser: string): Promise<string> {
  Object.defineProperty(navigator, "userAgent", { value: browser, configurable: true });
  const router = createRouter({
    routeTree: createRootRoute({ component: HomePage }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const { prelude } = await prerender(<RouterProvider router={router} />);
  return new Response(prelude).text();
}
