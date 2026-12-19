import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { MonthlySpendChart, spendByYear, spendChart } from "./monthly-spend-chart";

afterEach(cleanup);

const series = (first: string, count: number) => {
  const [year, month] = first.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    const label = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    return { month: label, spend: 100 * (index + 1) };
  });
};

const ticks = (chart: ReturnType<typeof spendChart>) =>
  chart.bars.map(({ period }) => chart.tick(period));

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

test("All time draws a bar per month for twelve months in one calendar year", () => {
  const chart = spendChart(series("2026-01", 12), true);

  expect(chart.byYear).toBe(false);
  expect(ticks(chart)).toEqual([
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ]);
});

test("All time names the year on each month when twelve months cross New Year", () => {
  const chart = spendChart(series("2025-11", 12), true);

  expect(chart.byYear).toBe(false);
  expect(chart.bars.length).toBe(12);
  expect(ticks(chart).slice(0, 3)).toEqual(["Nov 25", "Dec 25", "Jan 26"]);
  expect(ticks(chart).at(-1)).toBe("Oct 26");
  expect(chart.tooltipLabel("2026-01")).toBe("Jan 2026");
});

test("All time draws a bar per year once the history passes twelve months", () => {
  const chart = spendChart(series("2025-06", 13), true);

  expect(chart.byYear).toBe(true);
  expect(chart.bars).toEqual([
    { period: "2025", spend: 100 + 200 + 300 + 400 + 500 + 600 + 700 },
    { period: "2026", spend: 800 + 900 + 1000 + 1100 + 1200 + 1300 },
  ]);
  expect(ticks(chart)).toEqual(["2025", "2026"]);
  expect(chart.tooltipLabel("2026")).toBe("2026");
});

test("All time draws an empty series and a single month as months", () => {
  expect(spendChart([], true).bars).toEqual([]);

  const one = spendChart([{ month: "2026-03", spend: 500 }], true);
  expect(one.byYear).toBe(false);
  expect(ticks(one)).toEqual(["Mar"]);
});

test("This year and Last year draw months whatever the history", () => {
  const chart = spendChart(series("2025-01", 12), false);

  expect(chart.byYear).toBe(false);
  expect(ticks(chart)[0]).toBe("Jan");
});

const chartName = (subject: string, months: ReturnType<typeof series>, allTime: boolean) => {
  render(
    <MonthlySpendChart
      subject={subject}
      months={months}
      allTime={allTime}
      isLoading={false}
      emptyMessage="No dated Spend."
      currency="USD"
      locale="en-US"
    />,
  );
  const name = screen.getByRole("figure").getAttribute("aria-label");
  cleanup();
  return name;
};

test("each tab's chart is named by the bars it draws", () => {
  for (const subject of ["Collection Spend", "Order Spend", "Shipping Spend"]) {
    expect(chartName(subject, series("2025-11", 12), true)).toBe(`${subject} by month`);
    expect(chartName(subject, series("2025-11", 13), true)).toBe(`${subject} by year`);
    expect(chartName(subject, series("2025-01", 12), false)).toBe(`${subject} by month`);
  }
});
