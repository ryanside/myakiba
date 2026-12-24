import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QueryClient } from "@tanstack/react-query";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { searchSchema as ordersSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Restored } from "@myakiba/contracts/trash/schema";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { toast, Toaster } from "@/components/ui/toast";
import { createQueryClient } from "@/data/client";
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { answerCollection } from "../../test/collection-list";
import { collectionItem } from "../../test/collection-item";
import { movedToTrash } from "../../test/deleted";
import { order } from "../../test/order";
import { answerOrders } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

let queryClient: QueryClient | undefined;

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  queryClient?.clear();
  localStorage.clear();
});

const LISTS = [
  {
    place: "Orders",
    path: "/orders",
    noun: "orders",
    deleteOne: "Delete order",
    deleteAll: "Delete Orders",
    Grid: OrdersDataGrid,
    search: ordersSearchSchema,
    answer: (url: URL, ids: readonly string[]) =>
      answerOrders(
        url,
        ids.map((orderId) => ({ ...order, orderId, title: orderId })),
      ),
  },
  {
    place: "Collection",
    path: "/collection",
    noun: "items",
    deleteOne: "Delete item",
    deleteAll: "Delete",
    Grid: CollectionDataGrid,
    search: collectionSearchSchema,
    answer: (url: URL, ids: readonly string[]) =>
      answerCollection(
        url,
        ids.map((id) => collectionItem({ id, itemTitle: id })),
      ),
  },
] as const;

const IDS = Array.from({ length: 2000 }, (_, index) => `row-${String(index).padStart(4, "0")}`);
const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

async function openList({ path, Grid, search, answer }: (typeof LISTS)[number], query = "") {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  localStorage.setItem("orders:viewMode", JSON.stringify("table"));
  let deleted = new Set<string>();
  stubFetch(async (request) => {
    const url = new URL(request.url);
    if (request.method === "DELETE") {
      const body: { orderIds?: string[]; ids?: string[] } = await request.json();
      deleted = new Set(body.orderIds ?? body.ids);
      return Response.json(movedToTrash(deleted.size));
    }
    if (url.pathname === "/api/trash/restore") {
      deleted = new Set();
      return Response.json(ALL_BACK);
    }
    return answer(
      url,
      IDS.filter((id) => !deleted.has(id)),
    );
  });
  function Page() {
    useUndoKeys();
    return (
      <Toaster>
        <Grid />
      </Toaster>
    );
  }
  queryClient = createQueryClient();
  await renderAppRoute(
    `${path}${query}`,
    [{ path, component: Page, validateSearch: search }],
    queryClient,
  );
  await screen.findByText("row-0000");
  return userEvent.setup({ delay: null });
}

const firstRows = () =>
  screen
    .getAllByText(/^row-\d{4}$/u)
    .slice(0, 4)
    .map((title) => title.textContent);

function barTexts(): ReadonlySet<string> {
  const texts = new Set<string>();
  new MutationObserver(() => {
    const text = document.querySelector("[data-slot='action-bar-selection']")?.textContent;
    if (text) texts.add(text);
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
  return texts;
}
const count = (text: string) => waitFor(() => screen.getByText(text, { selector: "p" }));

describe.each(LISTS)("Undo in the list of $place", (list) => {
  test("puts a row back at its place, and the count follows", async () => {
    const user = await openList(list);
    await count(`2,000 ${list.noun}`);
    const row = screen.getByText("row-0001").closest("tr");
    if (!row) throw new Error("row-0001 is in no row");
    await user.click(within(row).getByRole("button", { name: "Open menu" }));
    await user.click(await screen.findByText(list.deleteOne));
    await count(`1,999 ${list.noun}`);
    expect(firstRows()).toEqual(["row-0000", "row-0002", "row-0003", "row-0004"]);

    await screen.findByText("Moved to Trash");
    await user.keyboard("{Meta>}z{/Meta}");
    await count(`2,000 ${list.noun}`);
    await waitFor(() =>
      expect(firstRows()).toEqual(["row-0000", "row-0001", "row-0002", "row-0003"]),
    );
  });

  test("brings back all 2,000 rows of Select all", async () => {
    const user = await openList(list);
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await user.click(
      within(screen.getByRole("toolbar")).getByRole("button", { name: list.deleteAll }),
    );
    await waitFor(() => expect(screen.queryAllByText(/^row-\d{4}$/u)).toEqual([]));
    await count(`0 ${list.noun}`);

    await screen.findByText("Moved to Trash");
    await user.keyboard("{Meta>}z{/Meta}");
    await count(`2,000 ${list.noun}`);
    await waitFor(() =>
      expect(firstRows()).toEqual(["row-0000", "row-0001", "row-0002", "row-0003"]),
    );
  });

  test("never calls the deleted rows filtered out, with a search on", async () => {
    const user = await openList(list, "?search=row");
    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    const shown = barTexts();
    await user.click(
      within(screen.getByRole("toolbar")).getByRole("button", { name: list.deleteAll }),
    );
    await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
    expect([...shown].filter((text) => text.includes("filtered out"))).toEqual([]);
  });
});
