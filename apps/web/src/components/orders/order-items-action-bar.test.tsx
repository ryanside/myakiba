import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import type { Saving } from "@/data/client";
import { OrderItemsActionBar } from "./order-items-action-bar";

afterEach(cleanup);

function renderBar(selected: ReadonlyMap<string, string>) {
  const onClearSelection = mock(() => {});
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
        onFillItems={write}
      />
    </QueryClientProvider>,
  );
  return onClearSelection;
}

test("Escape clears the selection", async () => {
  const onClearSelection = renderBar(new Map([["co-miku", "od-alpha"]]));
  await userEvent.setup().keyboard("{Escape}");
  expect(onClearSelection).toHaveBeenCalledTimes(1);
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
