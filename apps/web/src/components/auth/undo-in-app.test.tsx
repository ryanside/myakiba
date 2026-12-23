import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import type { RouterAppContext } from "@/routes/__root";
import { createSessionSource } from "@/lib/session";
import { answerAuth, resetAuthAnswers } from "../../../test/better-auth";
import { stubFetch } from "../../../test/app-route";
import { movedToTrash } from "../../../test/deleted";
import { signedInSession } from "../../../test/session";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));

const { Route: appRoute } = await import("@/routes/(app)/route");
const { authClient } = await import("@/lib/auth-client");
const { AuthRouterProvider } = await import("./auth-router-provider");
const { toast, Toaster } = await import("@/components/ui/toast");
const { useResourceMutation } = await import("@/data/client");
const { deleteListsCommand } = await import("@/data/resources/lists");
const { forgetDeletions } = await import("@/data/undo");

const other = signedInSession({
  session: { id: "session-2", userId: "user-2" },
  user: { id: "user-2", username: "other" },
});

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  resetAuthAnswers();
});

function Dashboard() {
  const { run } = useResourceMutation(deleteListsCommand);
  return (
    <button type="button" onClick={() => run(["list-1"])}>
      Delete
    </button>
  );
}

/** Opens the app the way it starts, signed in, on a page that deletes one List. */
async function openApp() {
  let account = signedInSession();
  answerAuth(() => Response.json(account));
  const writes: string[] = [];
  stubFetch((request) => {
    if (request.method === "GET") return Response.json({ items: [], totalCount: 0 });
    const { pathname } = new URL(request.url);
    writes.push(`${request.method} ${pathname}`);
    return Response.json(movedToTrash(1, "Miku"));
  });
  const sessions = createSessionSource();
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: appRoute.options.beforeLoad,
    component: appRoute.options.component,
  });
  const dashboard = createRoute({
    getParentRoute: () => app,
    path: "/dashboard",
    component: Dashboard,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([dashboard])]),
    history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
    context: { queryClient, readSession: sessions.read },
    defaultPendingMinMs: 0,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <AuthRouterProvider router={router} sessions={sessions} />
      </Toaster>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await screen.findByText("Moved to Trash");
  expect(writes).toEqual(["DELETE /api/lists"]);
  return {
    writes,
    signInAsAnother: async () => {
      account = other;
      await act(async () => authClient.$store.notify("$sessionSignal"));
    },
  };
}

const pressUndo = () => fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });

test("the undo keys work on every page of the app", async () => {
  const { writes } = await openApp();
  pressUndo();
  await waitFor(() => expect(writes).toEqual(["DELETE /api/lists", "POST /api/trash/restore"]));
});

test("a tab that changes account cannot undo the last account's delete", async () => {
  const { writes, signInAsAnother } = await openApp();
  const reset = spyOn(QueryClient.prototype, "resetQueries");
  await signInAsAnother();
  await waitFor(() => expect(reset).toHaveBeenCalled());
  reset.mockRestore();

  pressUndo();
  await act(() => Bun.sleep(50));
  expect(writes).toEqual(["DELETE /api/lists"]);
});
