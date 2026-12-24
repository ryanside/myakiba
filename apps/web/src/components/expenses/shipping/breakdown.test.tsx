import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { Breakdown } from "./breakdown";

afterEach(cleanup);

const method = (
  name: "EMS" | "SAL" | "DHL",
  spend: number,
  orderCount: number,
  averageShipping: number,
) => ({ method: name, spend, percentage: 0, orderCount, averageShipping });

test("each method row shows its paid Orders and its average per Order", () => {
  const { container } = render(
    <Breakdown
      data={{
        headline: { spend: 0, undatedSpend: { orders: 0, items: 0 } },
        summary: { spend: 0 },
        kpis: { chargedOrderCount: 0, freeOrderCount: 0, averageShipping: 0 },
        breakdown: [method("SAL", 10_034, 5, 2007), method("DHL", 4250, 1, 4250)],
        months: [],
      }}
      isLoading={false}
      isError={false}
      currency="USD"
      locale="en-US"
    />,
  );

  const text = container.textContent ?? "";
  expect(text).toContain("5 orders, $20.07 average");
  expect(text).toContain("1 order");
  expect(text).not.toContain("$42.50 average");
});
