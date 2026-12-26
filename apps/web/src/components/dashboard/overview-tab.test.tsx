import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { OverviewTab } from "./overview-tab";
import { ShopBreakdown } from "./shop-breakdown";

afterEach(cleanup);

test("the overview board says what each column shows, before the server has answered too", () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  render(
    <QueryClientProvider client={client}>
      <OverviewTab
        data={undefined}
        isLoading
        isError={false}
        error={null}
        currency="USD"
        locale="en-US"
        dateFormat="MM/DD/YYYY"
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText("On its way")).not.toBeNull();
  expect(screen.getByText("Collected in the last 30 days")).not.toBeNull();
  expect(screen.queryByText(/^Overdue or releasing/)).toBeNull();
  client.clear();
});

test("the month's Orders with no Shop are Unassigned, and are no shop in the count", () => {
  render(
    <ShopBreakdown
      data={[
        { shopName: "AmiAmi", orderCount: 2, totalAmount: 3000 },
        { shopName: "", orderCount: 1, totalAmount: 1000 },
      ]}
      currency="USD"
      locale="en-US"
    />,
  );

  expect(screen.getByText("3 orders across 1 shop")).toBeTruthy();
  expect(screen.getByText("Unassigned")).toBeTruthy();
});

test("a month of Orders with no Shop counts the Orders alone", () => {
  render(
    <ShopBreakdown
      data={[{ shopName: "", orderCount: 3, totalAmount: 1000 }]}
      currency="USD"
      locale="en-US"
    />,
  );

  expect(screen.getByText("3 orders")).toBeTruthy();
});
