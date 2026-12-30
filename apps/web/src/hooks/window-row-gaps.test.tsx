import { afterEach, expect, test } from "bun:test";
import { act, cleanup } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { renderInApp } from "../../test/app-route";
import { RowHeights, useWindowRows } from "./use-window-rows";

const LIST_TOP = 200;
const page = document.documentElement;

afterEach(() => {
  page.scrollTop = 0;
  Reflect.deleteProperty(page, "scrollHeight");
});

/** The same numbers on each run, so a failure comes back. */
function numbersFrom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return (state / 2_147_483_647) * below;
  };
}

type Rows = Pick<ReturnType<typeof useWindowRows>, "rows" | "spaceAfter" | "hold">;

type ListProps = {
  readonly keys: readonly string[];
  readonly heights: readonly number[];
  readonly measured: RowHeights;
  readonly onRender: (rows: Rows) => void;
};

function List({ keys, heights, measured, onRender }: ListProps) {
  const { measure, remeasure, ...rows } = useWindowRows({
    keys,
    layout: "one",
    heights: measured,
    estimatedHeight: 80,
    topOf: () => LIST_TOP - window.scrollY,
    heightIn: (element) => heights[Number(element.dataset["index"])] ?? 0,
  });
  useLayoutEffect(remeasure);
  useLayoutEffect(() => onRender(rows));
  return rows.rows.map(({ key, index }) => <div key={key} ref={measure} data-index={index} />);
}

function gapsWrongIn({ rows, spaceAfter }: Rows): string[] {
  const gaps = rows.map(({ index, spaceBefore }, position) => ({
    space: spaceBefore,
    between: `${rows[position - 1]?.index ?? "the top"} and ${index}`,
    touches: index === (rows[position - 1]?.index ?? -1) + 1,
  }));
  gaps.push({
    space: spaceAfter,
    between: `${rows.at(-1)?.index} and the end`,
    touches: false,
  });
  return gaps
    .filter(({ space, touches }) => (touches ? space !== 0 : !(space >= 0)))
    .map(({ space, between }) => `${space} px between ${between}`);
}

async function scrollThrough(random: (below: number) => number): Promise<readonly Rows[]> {
  const heightAtRandom = () => 20 + random(180);
  const heights = Array.from({ length: 1 + Math.floor(random(120)) }, heightAtRandom);
  const keys = heights.map((_, index) => `row ${index}`);
  const length = heights.reduce((sum, height) => sum + height, LIST_TOP);
  // Without a height the list takes every scroll for one past the end of the page.
  Object.defineProperty(page, "scrollHeight", { configurable: true, value: length });

  const renders: Rows[] = [];
  const onRender = (rows: Rows) => {
    if (rows.rows.length > 0) renders.push(rows);
  };
  const measured = new RowHeights();
  await renderInApp(<List keys={keys} heights={heights} measured={measured} onRender={onRender} />);
  const end = Math.max(0, length - window.innerHeight);
  for (const y of [0, random(end), end, random(end), random(end), 0]) {
    const { rows = [], hold } = renders.at(-1) ?? {};
    // A picture that loads or an edit changes a row's height after the list has placed it.
    for (const { index } of rows) if (random(3) < 1) heights[index] = heightAtRandom();
    hold?.(rows[Math.floor(random(rows.length))]?.key ?? "");
    act(() => {
      page.scrollTop = y;
      document.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
  }
  cleanup();
  return renders;
}

test("rows that touch have no space between them and no space is below zero, at any height and place", async () => {
  const wrong: string[] = [];
  let seen = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const renders = await scrollThrough(numbersFrom(seed * 7919));
    seen += renders.length;
    wrong.push(...renders.flatMap(gapsWrongIn));
  }
  expect(seen).toBeGreaterThan(80);
  if (wrong.length > 0)
    throw new Error(
      `A browser drops a height below zero, and the rows under it jump. Heights are sums of fractions, so a difference of two of them is not exact: return 0 for rows that touch, and floor the rest with Math.max(0, …).\n${wrong.slice(0, 10).join("\n")}`,
    );
});
