import { afterEach, expect, mock, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OrdersPageSearch } from "@myakiba/contracts/orders/schema";

let filters: OrdersPageSearch = {};
const applied: Partial<OrdersPageSearch>[] = [];

await mock.module("@/hooks/use-orders", () => ({
  useOrdersFilters: () => ({
    filters,
    setFilters: (change: (current: OrdersPageSearch) => Partial<OrdersPageSearch>) =>
      applied.push(change(filters)),
  }),
}));

const { OrdersQuickFilters } = await import("./orders-quick-filters");

afterEach(() => {
  filters = {};
  applied.length = 0;
});

const press = async (name: string) => {
  render(<OrdersQuickFilters />);
  await userEvent.click(screen.getByRole("button", { name }));
  return applied;
};

test("Unpaid narrows to Unpaid Orders and keeps the chosen statuses", async () => {
  filters = { status: ["Shipped"] };

  expect(await press("Unpaid")).toEqual([{ paid: false }]);
});

test("Paid replaces Unpaid, since an Order is one or the other", async () => {
  filters = { paid: false };

  expect(await press("Paid")).toEqual([{ paid: true }]);
});

test("pressing the chosen Paid chip again stops narrowing by Paid", async () => {
  filters = { paid: true };

  expect(await press("Paid")).toEqual([{ paid: undefined }]);
});

test("Overdue narrows to overdue Orders and keeps the chosen statuses and Paid", async () => {
  filters = { status: ["Ordered"], paid: false };

  const [next] = await press("Overdue");
  expect(next).toEqual({ overdue: true });
});

test("pressing Overdue again stops narrowing to overdue Orders", async () => {
  filters = { overdue: true };
  const { rerender } = render(<OrdersQuickFilters />);
  const pressed = (name: string) =>
    screen.getByRole("button", { name }).getAttribute("aria-pressed");
  expect(pressed("Overdue")).toBe("true");

  await userEvent.click(screen.getByRole("button", { name: "Overdue" }));
  expect(applied.length).toBe(1);
  const [next] = applied;
  expect(next !== undefined && "overdue" in next && next.overdue === undefined).toBe(true);

  filters = { ...filters, ...next };
  rerender(<OrdersQuickFilters />);
  expect(pressed("Overdue")).toBe("false");
  expect(pressed("All")).toBe("true");
});

const RELEASING = "Releasing this month";
const lit = (): string[] =>
  screen
    .getAllByRole("button")
    .filter((button) => button.getAttribute("aria-pressed") === "true")
    .map((button) => button.textContent ?? "");

async function pressAndApply(name: string): Promise<Partial<OrdersPageSearch> | undefined> {
  const { rerender } = render(<OrdersQuickFilters />);
  await userEvent.click(screen.getByRole("button", { name }));
  const [update] = applied;
  filters = { ...filters, ...update };
  rerender(<OrdersQuickFilters />);
  return update;
}

test("Releasing this month narrows to this month's Orders and leaves status and Paid as they were", async () => {
  filters = { status: ["Owned"], paid: true, releaseDateStart: "2026-01-01" };

  expect(await pressAndApply(RELEASING)).toStrictEqual({
    releaseMonth: "this",
    releaseDateStart: undefined,
    releaseDateEnd: undefined,
  });
  expect(lit()).toStrictEqual(["Owned", "Paid", RELEASING]);
});

test("This month from the Filters menu lights Releasing this month", () => {
  filters = { releaseMonth: "this" };
  render(<OrdersQuickFilters />);

  expect(lit()).toStrictEqual([RELEASING]);
});

test("next month from the Filters menu does not light Releasing this month", () => {
  filters = { status: ["Ordered", "Shipped"], releaseMonth: "next" };
  render(<OrdersQuickFilters />);

  expect(lit()).toStrictEqual(["Ordered", "Shipped"]);
});

test("pressing Releasing this month again lifts only the month", async () => {
  filters = { status: ["Ordered"], paid: false, releaseMonth: "this" };

  expect(await pressAndApply(RELEASING)).toStrictEqual({
    releaseMonth: undefined,
    releaseDateStart: undefined,
    releaseDateEnd: undefined,
  });
  expect(lit()).toStrictEqual(["Ordered", "Unpaid"]);
});

test("a status chip keeps the month", async () => {
  filters = { status: ["Ordered"], releaseMonth: "this" };

  expect(await pressAndApply("Owned")).toStrictEqual({
    status: ["Ordered", "Owned"],
  });
  expect(lit()).toStrictEqual(["Ordered", "Owned", RELEASING]);
});

test("All lifts Releasing this month with every chip", async () => {
  filters = { status: ["Owned"], paid: false, releaseMonth: "this" };
  await pressAndApply("All");

  expect(filters).toEqual({});
  expect(lit()).toStrictEqual(["All"]);
});

test("All leaves Next month from the Filters menu", async () => {
  filters = { status: ["Ordered"], releaseMonth: "next" };
  await pressAndApply("All");

  expect(filters).toEqual({ releaseMonth: "next" });
});
