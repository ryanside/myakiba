import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/orbitron/index.css";
import { createRouter } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { routeTree } from "./routeTree.gen";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import type { RouterAppContext } from "./routes/__root";
import { AuthRouterProvider } from "@/components/auth/auth-router-provider";
import { createSessionSource } from "@/lib/session";
import { createQueryClient } from "@/data/client";
import { leaveWithAppStyles } from "@/lib/app-styles";
import { loadFont } from "@/lib/load-font";
import { startScrollFadeFallback } from "@/lib/scroll-fade";
import { routerOptions } from "./router-options";

// Browsers lay text out in a fallback face until its webfont arrives, then move it. Starting
// Inter here, before the first route renders, lets the first layout use it.
void loadFont('1em "Inter Variable"');
startScrollFadeFallback();

const queryClient = createQueryClient();
const sessions = createSessionSource();

const router = createRouter({
  ...routerOptions,
  routeTree,
  context: {
    queryClient,
    readSession: sessions.read,
  } satisfies RouterAppContext,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.querySelector("#app");

if (!rootElement) {
  throw new Error("Root element not found");
}

// The homepage arrives with its markup already in place. Its route loads first, so the first render
// replaces that markup in one step.
if (rootElement.hasChildNodes()) {
  await router.load();
  leaveWithAppStyles(router.history);
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <QueryClientProvider client={queryClient}>
    <AuthRouterProvider router={router} sessions={sessions} />
    {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
  </QueryClientProvider>,
);
