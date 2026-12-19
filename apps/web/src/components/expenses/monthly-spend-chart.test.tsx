import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

test("a tooltip label that is not a period shows nothing instead of failing", () => {
  const months = spendChart(series("2024-01", 12), false);
  const years = spendChart(series("2015-01", 30), true);

  // The tooltip hands the series name ("Spend") when its label is not a string.
  for (const label of ["Spend", "", "2024-13", undefined, null, 2024]) {
    expect(months.tooltipLabel(label)).toBe("");
    expect(years.tooltipLabel(label)).toBe("");
  }
  expect(months.tooltipLabel("2024-03")).toBe("Mar 2024");
  expect(years.tooltipLabel("2024")).toBe("2024");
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

// The chart lays out in a 700 by 200 box, and each axis label measures like a short word.
spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
  return this instanceof SVGElement ? new DOMRect(0, 0, 30, 12) : new DOMRect(0, 0, 700, 200);
});

const doorChart = (months: ReturnType<typeof series>, allTime: boolean) => {
  const opened: string[] = [];
  const { container } = render(
    <MonthlySpendChart
      subject="Order Spend"
      months={months}
      allTime={allTime}
      isLoading={false}
      emptyMessage="No dated Spend."
      currency="USD"
      locale="en-US"
      onOpenYear={(year, { keyboard }) => opened.push(`${year}${keyboard ? " by keyboard" : ""}`)}
    />,
  );
  const wrapper = container.querySelector<HTMLElement>(".recharts-wrapper");
  if (!wrapper) throw new Error("Missing chart");
  return { opened, wrapper };
};

test("on All time each year's label is a door named by the year alone, opened by Enter, Space or a click", () => {
  const { opened } = doorChart(series("2023-01", 36), true);

  expect(screen.getAllByRole("button").map((door) => door.textContent)).toEqual([
    "2023",
    "2024",
    "2025",
  ]);
  fireEvent.keyDown(screen.getByRole("button", { name: "2024" }), { key: "Enter" });
  fireEvent.keyDown(screen.getByRole("button", { name: "2025" }), { key: " " });
  fireEvent.keyDown(screen.getByRole("button", { name: "2025" }), { key: "a" });
  fireEvent.click(screen.getByRole("button", { name: "2023" }));

  expect(opened).toEqual(["2024 by keyboard", "2025 by keyboard", "2023"]);
});

test("with more years than labels fit, every year stays a door and the drawn labels never touch", () => {
  const { opened } = doorChart(series("2007-01", 240), true);
  const doors = screen.getAllByRole("button");
  const drawn = doors.filter((door) => door.dataset.undrawn === undefined);
  const centres = drawn.map((door) => Number(door.querySelector("text")?.getAttribute("x")));
  const gaps = centres.slice(1).map((centre, index) => centre - (centres[index] ?? 0));

  expect(doors.map((door) => door.textContent)).toEqual(
    Array.from({ length: 20 }, (_, index) => String(2007 + index)),
  );
  expect(drawn.map((door) => door.textContent)).toEqual(
    Array.from({ length: 10 }, (_, index) => String(2008 + 2 * index)),
  );
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(44);
  fireEvent.keyDown(screen.getByRole("button", { name: "2007" }), { key: "Enter" });

  expect(opened).toEqual(["2007 by keyboard"]);
});

test("every year's focus ring, stroke included, stays inside the chart and centred on its label", () => {
  const { wrapper } = doorChart(series("2007-01", 240), true);
  const chartWidth = Number(wrapper.querySelector("svg")?.getAttribute("width"));
  const rings = screen.getAllByRole("button").map((door) => {
    const ring = door.querySelector("rect");
    const left = Number(ring?.getAttribute("x"));
    const width = Number(ring?.getAttribute("width"));
    return {
      left: left - 1,
      right: left + width + 1,
      offCentre: Math.abs(left + width / 2 - Number(door.querySelector("text")?.getAttribute("x"))),
    };
  });

  expect(Math.min(...rings.map(({ left }) => left))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...rings.map(({ right }) => right))).toBeLessThanOrEqual(chartWidth + 0.01);
  expect(Math.max(...rings.map(({ offCentre }) => offCentre))).toBeLessThan(0.01);
});

test("on All time a click anywhere in a year's column opens that year, with no hover first", () => {
  const { opened, wrapper } = doorChart(series("2023-01", 36), true);

  expect(wrapper.style.cursor).toBe("pointer");
  fireEvent.mouseMove(wrapper, { clientX: 660, clientY: 20 });
  fireEvent.click(wrapper, { clientX: 660, clientY: 20 });
  fireEvent.mouseMove(wrapper, { clientX: 120, clientY: 150 });
  fireEvent.click(wrapper, { clientX: 120, clientY: 150 });

  expect(opened).toEqual(["2025", "2023"]);
});

test("monthly bars are not doors", () => {
  for (const [months, allTime] of [
    [series("2025-11", 12), true],
    [series("2025-01", 12), false],
  ] as const) {
    const { opened, wrapper } = doorChart(months, allTime);

    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(wrapper.style.cursor).not.toBe("pointer");
    fireEvent.mouseMove(wrapper, { clientX: 660, clientY: 20 });
    fireEvent.click(wrapper, { clientX: 660, clientY: 20 });
    expect(opened).toEqual([]);
    cleanup();
  }
});

test("a year opened with the pointer still over the chart redraws as months without failing", () => {
  const chart = (months: ReturnType<typeof series>, allTime: boolean, isLoading: boolean) => (
    <MonthlySpendChart
      subject="Collection Spend"
      months={months}
      allTime={allTime}
      isLoading={isLoading}
      emptyMessage="No dated Spend."
      currency="USD"
      locale="en-US"
      onOpenYear={() => {}}
    />
  );
  const { container, rerender } = render(chart(series("2023-01", 36), true, false));
  const wrapper = container.querySelector<HTMLElement>(".recharts-wrapper");
  if (!wrapper) throw new Error("Missing chart");
  fireEvent.mouseMove(wrapper, { clientX: 120, clientY: 150 });
  fireEvent.click(wrapper, { clientX: 120, clientY: 150 });

  rerender(chart([], false, true));
  rerender(chart(series("2023-01", 12), false, false));

  expect(screen.getByRole("figure").getAttribute("aria-label")).toBe("Collection Spend by month");
});
