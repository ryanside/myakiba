import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { Restored } from "@myakiba/contracts/trash/schema";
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
const { SessionWatch } = await import("./session-watch");
const { Dialog, DialogContent, DialogTitle } = await import("@/components/ui/dialog");
const { toast, Toaster } = await import("@/components/ui/toast");
const { useResourceMutation } = await import("@/data/client");
const { deleteListsCommand } = await import("@/data/resources/lists");
const { purgeTrashCommand } = await import("@/data/resources/trash");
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
  dashboardMounts = 0;
});

let dashboardMounts = 0;

function Dashboard() {
  const { run } = useResourceMutation(deleteListsCommand);
  const { run: purge } = useResourceMutation(purgeTrashCommand);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    dashboardMounts += 1;
  }, []);
  return (
    <>
      <button type="button" onClick={() => run(["list-1"])}>
        Delete
      </button>
      <button type="button" onClick={() => purge({ all: true })}>
        Empty Trash
      </button>
      <button type="button" onClick={() => purge({ ids: ["t-1", "t-2"] })}>
        Delete forever
      </button>
      <button type="button" onClick={() => setEditing(true)}>
        Edit
      </button>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogTitle>Edit List</DialogTitle>
        </DialogContent>
      </Dialog>
    </>
  );
}

const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

async function openApp(restored = ALL_BACK) {
  let account: ReturnType<typeof signedInSession> | null = signedInSession();
  answerAuth(() => Response.json(account));
  const writes: string[] = [];
  stubFetch((request) => {
    if (!onlineManager.isOnline()) throw new TypeError("Failed to fetch");
    if (request.method === "GET") return Response.json({ items: [], totalCount: 0 });
    const { pathname } = new URL(request.url);
    writes.push(`${request.method} ${pathname}`);
    return Response.json(pathname === "/api/trash/restore" ? restored : movedToTrash(1, "Miku"));
  });
  const auth = renderHook(() => authClient.useSession());
  await act(() => auth.result.current.refetch());
  auth.unmount();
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
  const login = createRoute({
    getParentRoute: () => root,
    path: "/login",
    component: () => <h1>Login</h1>,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([dashboard]), login]),
    history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
    context: { queryClient, readSession: sessions.read },
    defaultPendingMinMs: 0,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <RouterProvider router={router} />
        <SessionWatch router={router} sessions={sessions} />
      </Toaster>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Delete" });
  const signInAs = async (next: typeof account) => {
    account = next;
    await act(async () => authClient.$store.notify("$sessionSignal"));
  };
  return { writes, signInAsAnother: () => signInAs(other), signOut: () => signInAs(null) };
}

async function openAppAndDelete(restored?: Restored) {
  const app = await openApp(restored);
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await screen.findByText("Moved to Trash");
  expect(app.writes).toEqual(["DELETE /api/lists"]);
  return app;
}

const pressUndo = () => fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });

test("the undo keys work on every page of the app", async () => {
  const { writes } = await openAppAndDelete();
  pressUndo();
  await waitFor(() => expect(writes).toEqual(["DELETE /api/lists", "POST /api/trash/restore"]));
});

test("a tab that changes account cannot undo the last account's delete", async () => {
  const { writes, signInAsAnother } = await openAppAndDelete();
  const reset = spyOn(QueryClient.prototype, "resetQueries");
  await signInAsAnother();
  await waitFor(() => expect(reset).toHaveBeenCalled());
  reset.mockRestore();

  pressUndo();
  await act(() => Bun.sleep(50));
  expect(writes).toEqual(["DELETE /api/lists"]);
});

const partialUndos: [string, Restored][] = [
  [
    "that left a record in Trash",
    { ...ALL_BACK, left: [{ id: "t-1", title: "Rin", reason: "orderGone" }] },
  ],
  [
    "that brought a record back changed",
    { ...ALL_BACK, skipped: { ...ALL_BACK.skipped, listPlaces: 1 } },
  ],
];

test.each(partialUndos)(
  "the notice of an Undo %s is gone once another account signs in",
  async (_what, restored) => {
    const { signInAsAnother } = await openAppAndDelete(restored);
    pressUndo();
    await screen.findByText("Not fully restored");

    await signInAsAnother();
    await waitFor(() => expect(screen.queryByText("Not fully restored")).toBeNull());
  },
);

test("the notice of a partial Undo is gone once its account signs out elsewhere", async () => {
  const { signOut } = await openAppAndDelete(partialUndos[0]?.[1]);
  pressUndo();
  await screen.findByText("Not fully restored");

  await signOut();
  await screen.findByRole("heading", { name: "Login" });
  await waitFor(() => expect(screen.queryByText("Not fully restored")).toBeNull());
});

test("the toast of any other write is gone once another account signs in", async () => {
  const { signInAsAnother } = await openApp();
  fireEvent.click(screen.getByRole("button", { name: "Delete forever" }));
  await screen.findByText("Deleted forever");

  await signInAsAnother();
  await waitFor(() => expect(screen.queryByText("Deleted forever")).toBeNull());
});

async function openEditor() {
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByRole("dialog", { name: "Edit List" });
}

test("a dialog one account opened is gone once another account signs in", async () => {
  const { signInAsAnother } = await openApp();
  expect(dashboardMounts).toBe(1);
  await openEditor();

  await signInAsAnother();
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit List" })).toBeNull());
  await screen.findByRole("button", { name: "Delete" });
  expect(dashboardMounts).toBe(2);
});

test("a dialog is gone once its account signs out", async () => {
  const { signOut } = await openApp();
  await openEditor();

  await signOut();
  await screen.findByRole("heading", { name: "Login" });
  expect(screen.queryByRole("dialog", { name: "Edit List" })).toBeNull();
});

test("a delete still waiting for the network is dropped once the tab hears of another account", async () => {
  const { writes, signInAsAnother } = await openApp();
  onlineManager.setOnline(false);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(() => Bun.sleep(50));
    await signInAsAnother();
    await act(() => Bun.sleep(50));
  } finally {
    await act(async () => onlineManager.setOnline(true));
  }
  await act(() => Bun.sleep(100));
  expect(writes).toEqual([]);
});

test.each([
  ["Empty Trash", "Couldn't empty Trash"],
  ["Delete forever", "Couldn't delete"],
])(
  "%s confirmed offline never goes out as the account that signed in elsewhere",
  async (name, failed) => {
    const { writes, signInAsAnother } = await openApp();
    onlineManager.setOnline(false);
    try {
      fireEvent.click(screen.getByRole("button", { name }));
      await screen.findByText(failed);
    } finally {
      await act(async () => onlineManager.setOnline(true));
    }
    await signInAsAnother();
    await act(() => Bun.sleep(100));
    expect(writes).toEqual([]);
  },
);
