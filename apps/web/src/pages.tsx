import { QueryClientProvider } from "@tanstack/react-query";
import { RouterContextProvider } from "@tanstack/react-router";
import type { AnyRouter, Router } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SessionWatch } from "@/components/auth/session-watch";
import { Toaster } from "@/components/ui/toast";
import { createQueryClient } from "@/data/client";
import { createSessionSource } from "@/lib/session";
import type { RouterAppContext } from "./routes/__root";
import { routeTree } from "./routeTree.gen";

// Every page but the homepage, with what they all need and the homepage does not: the session, the data
// and the toasts. `main.tsx` loads this file before it shows any of them.

declare module "@tanstack/react-router" {
  interface Register {
    router: Router<typeof routeTree>;
  }
}

const queryClient = createQueryClient();
const sessions = createSessionSource();

export function addPages(router: AnyRouter) {
  router.update({
    ...router.options,
    routeTree,
    context: { queryClient, readSession: sessions.read } satisfies RouterAppContext,
  });
  // The homepage hangs from the same root route, so the router does not see that its tree grew.
  router.setRoutes(router.buildRouteTree());
}

export function PagesRuntime({
  router,
  children,
}: {
  readonly router: AnyRouter;
  readonly children: ReactNode;
}) {
  return (
    <RouterContextProvider router={router}>
      <QueryClientProvider client={queryClient}>
        <SessionWatch router={router} sessions={sessions} />
        <Toaster />
        {children}
      </QueryClientProvider>
    </RouterContextProvider>
  );
}
