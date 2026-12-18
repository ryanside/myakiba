import { expect, test } from "bun:test";
import { spendByYear } from "./monthly-spend-chart";

test("All time adds each month into its calendar year, keeping a year with no Spend", () => {
  expect(
    spendByYear([
      { month: "2024-12", spend: 1000 },
      { month: "2025-01", spend: 0 },
      { month: "2025-12", spend: 0 },
      { month: "2026-01", spend: 250 },
      { month: "2026-02", spend: 125 },
    ]),
  ).toEqual([
    { period: "2024", spend: 1000 },
    { period: "2025", spend: 0 },
    { period: "2026", spend: 375 },
  ]);
});
