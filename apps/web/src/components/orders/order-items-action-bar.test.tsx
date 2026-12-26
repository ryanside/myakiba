import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { Saving } from "@/data/client";
import { OrderItemsActionBar } from "./order-items-action-bar";

afterEach(cleanup);

function renderBar(selected: ReadonlyMap<string, string>) {
  const onClearSelection = mock(() => {});
  const fills: { readonly ids: readonly string[]; readonly fill: ItemFill }[] = [];
  const onFillItems = async (ids: ReadonlySet<string>, fill: ItemFill): Saving => {
    fills.push({ ids: [...ids], fill });
    return Result.ok();
  };
  const write = async (): Saving => Result.ok();
  const queryClient = new QueryClient();
  queryClient.setQueryData(["vocabulary"], { shops: [], tags: [], scales: [] });
  render(
    <QueryClientProvider client={queryClient}>
      <OrderItemsActionBar
        selectedItems={{
          collectionIds: new Set(selected.keys()),
          orderIds: new Set(selected.values()),
        }}
        currency="USD"
        isMovingItems={false}
        isSplitting={false}
        isDeletingItems={false}
        isDeletingOrders={false}
        isFillingItems={false}
        onClearSelection={onClearSelection}
        onMoveItem={write}
        onMoveToNew={write}
        onDeleteItems={write}
        onFillItems={onFillItems}
      />
    </QueryClientProvider>,
  );
  return { fills, onClearSelection };
}

test("Escape clears the selection", async () => {
  const { onClearSelection } = renderBar(new Map([["co-miku", "od-alpha"]]));
  await userEvent.setup().keyboard("{Escape}");
  expect(onClearSelection).toHaveBeenCalledTimes(1);
});

test("a fill of the selected Order Items closes the popover and keeps the selection", async () => {
  const { fills, onClearSelection } = renderBar(
    new Map([
      ["co-miku", "od-alpha"],
      ["co-rin", "od-alpha"],
    ]),
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Fill" }));
  const fillAll = await screen.findByRole("dialog", { name: "Fill all" });
  await user.click(within(fillAll).getByRole("button", { name: "Status" }));
  await user.click(await screen.findByRole("combobox", { name: "Status" }));
  await user.click(await screen.findByRole("option", { name: "Shipped" }));
  await user.click(screen.getByRole("button", { name: "Fill 2 selected" }));

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Fill all" })).toBeNull());
  expect(fills).toEqual([
    { ids: ["co-miku", "co-rin"], fill: { field: "status", value: "Shipped" } },
  ]);
  expect(onClearSelection).not.toHaveBeenCalled();
});

test("past the write cap, moving and removing show it and are off, and Fill stays on", () => {
  const select = (count: number) =>
    renderBar(new Map(Array.from({ length: count }, (_, index) => [`co-${index}`, "od-1"])));
  const actions = () =>
    screen
      .getAllByRole<HTMLButtonElement>("button")
      .map((button) => `${button.textContent}${button.disabled ? " off" : ""}`)
      .filter((action) => /Move|Remove|Fill/u.test(action));

  select(5000);
  expect(actions()).toEqual(["Move Item", "Fill", "Remove Items"]);
  cleanup();

  select(5001);
  expect(actions()).toEqual(["Move Item (max 5,000) off", "Fill", "Remove Items (max 5,000) off"]);
});
