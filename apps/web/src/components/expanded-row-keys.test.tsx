import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { searchSchema as ordersSearchSchema } from "@myakiba/contracts/orders/schema";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { toast, Toaster } from "@/components/ui/toast";
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { movedToTrash } from "../../test/deleted";
import { order } from "../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

let queryClient = new QueryClient();
let writes: string[] = [];

beforeEach(() => {
  writes = [];
  localStorage.setItem("orders:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  let items = ["Miku", "Rin"].map((itemTitle) =>
    collectionItem({ id: itemTitle, orderId: "order-1", itemTitle, status: "Ordered" }),
  );
  stubFetch((request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== "GET") {
      writes.push(`${request.method} ${path}`);
      items = items.filter(({ id }) => !path.endsWith(`/${id}`));
      return Response.json(movedToTrash());
    }
    if (readsOrderItems(url)) return answerOrderItems(url, items);
    return answerOrders(url, [
      { ...order, orderId: "order-1", title: "Alpha", itemCount: items.length },
    ]);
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

function OrdersPage() {
  useUndoKeys();
  return (
    <Toaster>
      <OrdersDataGrid />
    </Toaster>
  );
}

function rowOf(title: string) {
  const row = screen.getByText(title).closest("tr");
  if (!row) throw new Error(`"${title}" is in no row`);
  return within(row);
}

async function renderExpandedOrder() {
  await renderAppRoute(
    "/orders",
    [{ path: "/orders", component: OrdersPage, validateSearch: ordersSearchSchema }],
    queryClient,
  );
  const user = userEvent.setup({ delay: null });
  await screen.findByText("Alpha");
  await user.click(rowOf("Alpha").getByRole("button", { name: "Expand row" }));
  await screen.findByText("Rin");
  return user;
}

const REMOVED = "DELETE /api/orders/order-1/items/Rin";

async function renderWithRinRemoved() {
  const user = await renderExpandedOrder();
  await user.click(rowOf("Rin").getByRole("button", { name: "Open menu" }));
  await user.click(await screen.findByText("Remove item"));
  await waitFor(() => expect(screen.queryByText("Rin")).toBeNull());
  expect(writes).toEqual([REMOVED]);
  return user;
}

test.each([
  ["a checkbox", "checkbox", "Select row"],
  ["a closed Status dropdown", "combobox", "Status"],
])("Cmd+Z undoes from %s inside an expanded row", async (_control, role, name) => {
  const user = await renderWithRinRemoved();
  act(() => rowOf("Miku").getByRole(role, { name }).focus());
  await user.keyboard("{Meta>}z{/Meta}");
  await waitFor(() => expect(writes).toEqual([REMOVED, "POST /api/trash/restore"]));
});

test("Cmd+Z stays the browser's in a field being edited inside an expanded row", async () => {
  const user = await renderWithRinRemoved();
  await user.click(rowOf("Miku").getByRole("button", { name: /edit Price$/ }));
  expect(document.activeElement?.tagName).toBe("INPUT");
  await user.keyboard("{Meta>}z{/Meta}");
  await act(() => Bun.sleep(50));
  expect(writes).toEqual([REMOVED]);
});

test("Escape in an open menu inside an expanded row closes it first, and only then the selection", async () => {
  const user = await renderExpandedOrder();
  await user.click(rowOf("Miku").getByRole("checkbox", { name: "Select row" }));
  await screen.findByRole("toolbar");

  for (const [role, name, popup] of [
    ["combobox", "Status", "listbox"],
    ["button", "Open menu", "menu"],
  ] as const) {
    await user.click(rowOf("Miku").getByRole(role, { name }));
    await screen.findByRole(popup);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole(popup)).toBeNull());
    expect(screen.getByRole("toolbar").textContent).toContain("1 item selected");
  }

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
});

test("Escape in an open Price editor inside an expanded row closes it first, and only then the selection", async () => {
  const user = await renderExpandedOrder();
  await user.click(rowOf("Miku").getByRole("checkbox", { name: "Select row" }));
  await screen.findByRole("toolbar");

  await user.click(rowOf("Miku").getByRole("button", { name: /edit Price$/ }));
  await user.keyboard("{Escape}");
  await rowOf("Miku").findByRole("button", { name: /edit Price$/ });
  expect(screen.getByRole("toolbar").textContent).toContain("1 item selected");

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
});
