import "../../test/ask-again-at-once";
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { Result } from "better-result";
import { LoadError } from "@/components/page-states";
import { wishlist } from "@/data/resources/wishlist";
import { getCollectionIds, getCollectionRows } from "./collection";
import { getDashboard, getMonthlyDashboard } from "./dashboard";
import { getExpensesCollection, getExpensesOrders, getExpensesShipping } from "./expenses";
import { getList, getListMembers, getLists } from "./lists";
import { getOrderIds, getOrderItemIds, getOrderItemRows, getOrderRows } from "./orders";
import { getItemDatabaseItems } from "./search";

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function answerWith(status: number) {
  globalThis.fetch = Object.assign(async () => new Response("Server detail", { status }), {
    preconnect: realFetch.preconnect,
  });
}

async function failureOf(load: () => Promise<Result<object, Error>>): Promise<Error> {
  const result = await load();
  if (result.isErr()) return result.error;
  throw new Error("the load did not fail");
}

async function rejectionOf(load: () => Promise<object>): Promise<Error> {
  try {
    await load();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error("the load did not reject with an Error");
}

/** The failure keeps the server's answer for diagnosis, apart from the text a user sees. */
function expectDiagnostic(error: Error, status: number) {
  expect(error).toMatchObject({ status, body: "Server detail" });
}

function expectShownMessage(error: Error, status: number) {
  render(<LoadError title="Could not load" error={error} />);
  expect(
    screen.getByText(status === 400 ? "Server detail" : "The server didn't answer."),
  ).toBeTruthy();
}

const NEWEST = { sort: "createdAt", order: "desc" } as const;

const reads = [
  ["Collection", () => getCollectionIds({}), "Failed to get collection"],
  ["Collection rows", () => getCollectionRows(["item-1"]), "Failed to get collection"],
  ["Orders", () => getOrderIds({}), "Failed to get orders"],
  ["Order rows", () => getOrderRows(["order-1"]), "Failed to get orders"],
  ["Order Item ids", () => getOrderItemIds("order-1", NEWEST), "Failed to get order items"],
  ["Order Item rows", () => getOrderItemRows("order-1", ["item-1"]), "Failed to get order items"],
  ["Collection expenses", () => getExpensesCollection(), "Failed to get collection expenses"],
  ["Order expenses", () => getExpensesOrders(), "Failed to get order expenses"],
  ["Shipping expenses", () => getExpensesShipping(), "Failed to get shipping expenses"],
  ["Lists", () => getLists(25, 0), "Failed to get lists"],
  ["List detail", () => getList("list-1"), "Failed to get list"],
  ["List members", () => getListMembers("list-1", 25, 0), "Failed to load List"],
  ["Dashboard overview", () => getDashboard(), "Failed to get dashboard"],
  ["Dashboard monthly", () => getMonthlyDashboard(11, 2026), "Failed to get monthly dashboard"],
  [
    "Item Database",
    () => getItemDatabaseItems({ query: undefined, page: 1, pageSize: 25 }),
    "Failed to search item database",
  ],
] as const;

describe.each(reads)("%s diagnostics", (_name, load, fallback) => {
  test.each([400, 503])("keeps the diagnostic apart from the %d user message", async (status) => {
    answerWith(status);
    const error = await failureOf(load);
    expectDiagnostic(error, status);
    expect(error.message).toBe(status === 400 ? "Server detail" : fallback);
    expectShownMessage(error, status);
  });
});

describe("Wishlist diagnostics", () => {
  test.each([400, 503])("separates diagnostics from the %d user message", async (status) => {
    answerWith(status);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    try {
      const error = await rejectionOf(() =>
        client.fetchInfiniteQuery(
          wishlist.items.options({ releaseStatus: "all", today: "2026-11-05" }),
        ),
      );
      expectDiagnostic(error, status);
      expect(error.message).toBe(status === 400 ? "Server detail" : "Failed to load Wishlist");
      expectShownMessage(error, status);
    } finally {
      client.clear();
    }
  });
});
