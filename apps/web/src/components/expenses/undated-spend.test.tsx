import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import type {
  ExpensesCollectionResponse,
  ExpensesOrdersResponse,
  ExpensesShippingResponse,
} from "@myakiba/contracts/expenses/schema";
import { CollectionSummary } from "./collection/collection-summary";
import { OrderSummary } from "./orders/order-summary";
import { ShippingSummary } from "./shipping/shipping-summary";

afterEach(cleanup);

const contribution = { spend: 0, percentage: 0, count: 0 };

function collection(undatedSpend: number): ExpensesCollectionResponse {
  return {
    summary: {
      spend: 160_000,
      undatedSpend,
      orderLinked: contribution,
      standalone: contribution,
    },
    kpis: { itemCount: 0, averageItemCost: 0, shopCount: 0 },
    breakdown: [],
    spendingByPeriod: [],
    cumulativeSpending: [],
    averageCostByPeriod: [],
    averageCostToDate: [],
  };
}

function orders(undatedSpend: number): ExpensesOrdersResponse {
  return {
    summary: {
      spend: 130_000,
      undatedSpend,
      orderItems: { spend: 0, percentage: 0 },
      fees: { spend: 0, percentage: 0 },
    },
    kpis: { paidOrderCount: 0, orderItemCount: 0, unpaidOrderCount: 0, unpaidCosts: 0 },
    breakdown: [],
    spendingByPeriod: [],
    cumulativeSpending: [],
    averageCostsByPeriod: [],
    averageCostsToDate: [],
  };
}

function shipping(undatedSpend: number): ExpensesShippingResponse {
  return {
    summary: { spend: 30_000, undatedSpend },
    kpis: { methodCount: 0, chargedOrderCount: 0, freeOrderCount: 0, averageShipping: 0 },
    breakdown: [],
    spendByMethodAndPeriod: [],
    cumulativeSpendByMethod: [],
    averageCostByMethodAndPeriod: [],
    averageCostByMethodToDate: [],
    averageCostByItemCount: [],
  };
}

const money = { currency: "USD", locale: "en-US", isLoading: false } as const;
const line = (amount: string) => `${amount} not included (no date)`;

test("each Summary says how much of its Spend has no date", () => {
  render(<CollectionSummary data={collection(280_000)} {...money} />);
  render(<OrderSummary data={orders(300_000)} {...money} />);
  render(<ShippingSummary data={shipping(40_000)} {...money} />);

  expect([
    screen.queryByText(line("$2,800.00")) !== null,
    screen.queryByText(line("$3,000.00")) !== null,
    screen.queryByText(line("$400.00")) !== null,
  ]).toEqual([true, true, true]);
});

test("a Summary with no undated Spend shows no line", () => {
  render(<CollectionSummary data={collection(0)} {...money} />);
  render(<OrderSummary data={orders(0)} {...money} />);
  render(<ShippingSummary data={shipping(0)} {...money} />);

  expect(screen.queryAllByText(/not included \(no date\)/).length).toBe(0);
});
