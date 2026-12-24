import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { PurgeBody, RestoreBody, Restored } from "@myakiba/contracts/trash/schema";
import { searchSchema as ordersSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { toast, Toaster } from "@/components/ui/toast";
import { createQueryClient, runWrite } from "@/data/client";
import { deleteListsCommand } from "@/data/resources/lists";
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { Route } from "@/routes/(app)/trash";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { order } from "../../../test/order";
import { answerOrders } from "../../../test/orders-list";
import { movedToTrash } from "../../../test/deleted";
import { z } from "zod";
import type { TrashRow } from "./trash-row";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

const DAY_MS = 86_400_000;
const deletedDaysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

const MIKU: TrashRow = {
  id: "t-miku",
  kind: "collectionItem",
  title: "Miku",
  itemCount: null,
  deletedAt: deletedDaysAgo(0),
};
const PREORDER: TrashRow = {
  id: "t-order",
  kind: "order",
  title: "AmiAmi preorder",
  itemCount: 3,
  deletedAt: deletedDaysAgo(18.5),
};
const FAVORITES: TrashRow = {
  id: "t-list",
  kind: "list",
  title: "Favorites",
  itemCount: 4,
  deletedAt: deletedDaysAgo(29.9),
};

const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

const server = {
  rows: [] as TrashRow[],
  orders: [] as Order[],
  writes: [] as (RestoreBody | PurgeBody)[],
  refuse: null as (() => Response) | null,
  failReads: false,
  heldRead: null as Promise<null> | null,
  trashReads: 0,
};
let queryClient: QueryClient;

beforeEach(() => {
  server.rows = [MIKU, PREORDER, FAVORITES];
  server.orders = [];
  server.writes = [];
  server.refuse = null;
  server.failReads = false;
  server.heldRead = null;
  server.trashReads = 0;
  queryClient = createQueryClient();
  stubFetch(async (request) => {
    if (!onlineManager.isOnline()) throw new TypeError("Failed to fetch");
    const url = new URL(request.url);
    const { pathname } = url;
    if (request.method === "GET") {
      if (pathname === "/api/trash") {
        if (server.failReads) return new Response("Trash is resting", { status: 400 });
        const page = { items: server.rows, totalCount: server.rows.length };
        server.trashReads += 1;
        await server.heldRead;
        return Response.json(page);
      }
      return answerOrders(url, server.orders);
    }
    if (pathname === "/api/lists") {
      server.rows = [FAVORITES];
      return Response.json(movedToTrash(1, "Favorites"));
    }
    if (pathname === "/api/orders") {
      server.orders = [];
      return Response.json(movedToTrash(1, "Alpha"));
    }
    const body: RestoreBody & PurgeBody = await request.json();
    server.writes.push(body);
    if (server.refuse) return server.refuse();
    if ("batchId" in body) server.orders = [ALPHA];
    server.rows = server.rows.filter(({ id }) => "ids" in body && !body.ids.includes(id));
    return Response.json(pathname.endsWith("/restore") ? ALL_BACK : { count: 1 });
  });
});

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const ALPHA: Order = { ...order, orderId: "od-alpha", title: "Alpha" };

const Page = Route.options.component ?? (() => null);

function TrashPage() {
  return (
    <Toaster>
      <main id="main-content" tabIndex={-1}>
        <Page />
      </main>
    </Toaster>
  );
}

function OrdersPage() {
  useUndoKeys();
  return (
    <Toaster>
      <OrdersDataGrid />
    </Toaster>
  );
}

async function openPage(path: "/trash" | "/orders") {
  await renderAppRoute(
    path,
    [
      { path: "/trash", component: TrashPage, validateSearch: z.object({}) },
      { path: "/orders", component: OrdersPage, validateSearch: ordersSearchSchema },
    ],
    queryClient,
  );
  return userEvent.setup({ delay: null });
}

const button = (name: string) => screen.getByRole("button", { name });
const shown = () => screen.queryAllByRole("listitem").map((row) => row.textContent);
const focused = () =>
  document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.id;

test("the page lists what was deleted, how much an Order held and how long is left", async () => {
  await openPage("/trash");
  await screen.findByText("Miku");

  expect(shown()).toEqual([
    "MikuCollection item · 30 days leftRestore",
    "AmiAmi preorderOrder · 3 items · 12 days leftRestore",
    "FavoritesList · 1 day leftRestore",
  ]);
});

test("Restore needs no question, and focus moves to the row that takes its place", async () => {
  const user = await openPage("/trash");
  await screen.findByText("Miku");

  button("Restore AmiAmi preorder").focus();
  await user.keyboard("{Enter}");

  await waitFor(() => expect(shown()).toHaveLength(2));
  expect(server.writes).toEqual([{ ids: ["t-order"] }]);
  await waitFor(() => expect(focused()).toBe("Restore Favorites"));
  await screen.findByText("Restored");
});

test("a restore the server refuses says why and keeps the row", async () => {
  const user = await openPage("/trash");
  await screen.findByText("Miku");
  const reason = "Its order is gone. Restore the order first.";
  server.refuse = () => new Response(reason, { status: 409 });

  await user.click(button("Restore Miku"));

  await screen.findByText(reason);
  await waitFor(() => expect(shown()).toHaveLength(3));
});

test("Delete forever asks first, naming the record, and Cancel keeps it", async () => {
  const user = await openPage("/trash");
  await screen.findByText("Miku");

  await user.click(button("Delete Miku forever"));
  const asked = await screen.findByRole("dialog", { name: "Delete forever?" });
  expect(within(asked).getByText("Miku can't be restored after this.")).toBeTruthy();
  await user.click(within(asked).getByRole("button", { name: "Cancel" }));
  expect(server.writes).toEqual([]);

  await user.click(button("Delete Miku forever"));
  const again = await screen.findByRole("dialog", { name: "Delete forever?" });
  await user.click(within(again).getByRole("button", { name: "Delete forever" }));

  await waitFor(() => expect(shown()).toHaveLength(2));
  expect(server.writes).toEqual([{ ids: ["t-miku"] }]);
  await waitFor(() => expect(focused()).toBe("Restore AmiAmi preorder"));
});

test("Empty Trash asks first, then leaves the page empty", async () => {
  const user = await openPage("/trash");
  await screen.findByText("Miku");

  await user.click(button("Empty Trash"));
  const asked = await screen.findByRole("dialog", { name: "Empty Trash?" });
  expect(server.writes).toEqual([]);
  await user.click(within(asked).getByRole("button", { name: "Empty Trash" }));

  await screen.findByText("Trash is empty");
  expect(server.writes).toEqual([{ all: true }]);
  expect(screen.queryByRole("button", { name: "Empty Trash" })).toBeNull();
  await waitFor(() => expect(focused()).toBe("main-content"));
});

test.each([
  ["Empty Trash", "Empty Trash", "Couldn't empty Trash"],
  ["Delete Miku forever", "Delete forever", "Couldn't delete"],
])("%s fails at once offline, and never goes out later", async (opens, confirms, failed) => {
  const user = await openPage("/trash");
  await screen.findByText("Miku");
  await user.click(button(opens));
  const asked = await screen.findByRole("dialog");
  onlineManager.setOnline(false);
  try {
    await user.click(within(asked).getByRole("button", { name: confirms }));
    await screen.findByText(failed);
  } finally {
    await act(async () => onlineManager.setOnline(true));
  }
  await act(() => Bun.sleep(100));

  expect(server.writes).toEqual([]);
  expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(3);
});

test("a page that did not load says so and offers nothing to empty", async () => {
  server.failReads = true;
  queryClient.setDefaultOptions({ queries: { retry: false } });
  await openPage("/trash");

  await screen.findByText("Couldn't load Trash");
  expect(screen.queryByText("Trash is empty")).toBeNull();
  expect(screen.queryByRole("button", { name: "Empty Trash" })).toBeNull();
});

test("a List deleted while the page loads shows, though the first read began before it", async () => {
  server.rows = [];
  const firstRead = Promise.withResolvers<null>();
  server.heldRead = firstRead.promise;
  await openPage("/trash");
  await waitFor(() => expect(server.trashReads).toBe(1));
  server.heldRead = null;

  const deleting = runWrite(queryClient, deleteListsCommand, ["list-1"]);
  await act(() => Bun.sleep(20));
  await act(async () => {
    firstRead.resolve(null);
    await deleting;
  });
  await screen.findByText("Favorites");
  await act(() => Bun.sleep(20));
  expect(shown()).toHaveLength(1);
});

test("an Order undone with the keys is back on the Orders page without a reload", async () => {
  localStorage.setItem("orders:viewMode", JSON.stringify("table"));
  server.orders = [ALPHA];
  const user = await openPage("/orders");
  await screen.findByText("Alpha");

  await user.click(button("Open menu"));
  await user.click(await screen.findByText("Delete order"));
  await screen.findByText("Moved to Trash");
  expect(screen.queryByRole("dialog", { name: /Delete/ })).toBeNull();
  await waitFor(() => expect(document.querySelector("tbody")?.textContent).not.toContain("Alpha"));

  await user.keyboard("{Meta>}z{/Meta}");

  await waitFor(() => expect(document.querySelector("tbody")?.textContent).toContain("Alpha"));
});
