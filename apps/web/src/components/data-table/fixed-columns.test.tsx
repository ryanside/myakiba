import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { compile } from "tailwindcss";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { ARRANGED_PAGES } from "../../../test/arranged-pages";
import { collectionItem } from "../../../test/collection-item";
import { answerCollection } from "../../../test/collection-list";
import { order } from "../../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../../test/orders-list";

let utilities: Awaited<ReturnType<typeof compile>>;
beforeAll(async () => {
  utilities = await compile(
    "@theme inline { --spacing: 4px; } @custom-variant pointer-coarse (&); @tailwind utilities;",
  );
});

const ITEMS = ["Alpha", "Beta"].map((itemTitle) => collectionItem({ id: itemTitle, itemTitle }));
const ORDERS = ["First", "Second"].map((title) => ({
  ...order,
  orderId: title,
  title,
  itemCount: ITEMS.length,
}));

let queryClient = new QueryClient();
beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stubFetch((request) => {
    const url = new URL(request.url);
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.startsWith("/api/collection")) return answerCollection(url, ITEMS);
    if (readsOrderItems(url)) return answerOrderItems(url, ITEMS);
    if (url.pathname === "/api/orders/First") return Response.json(ORDERS[0]);
    return answerOrders(url, ORDERS);
  });
});
afterEach(() => {
  queryClient.clear();
  localStorage.clear();
  document.head.innerHTML = "";
});

function px(length: string): number {
  const [, unit, times = 1] = /^(?:calc\()?(-?[\d.]+)px(?: \* (-?[\d.]+)\))?$/u.exec(length) ?? [];
  if (!unit) throw new Error(`"${length}" is not a width this test can measure`);
  return Number(unit) * Number(times);
}

const sum = (lengths: readonly number[]): number =>
  lengths.reduce((total, length) => total + length, 0);

function widthOf(control: Element): number {
  const style = getComputedStyle(control);
  const margins = [
    style.marginInline,
    style.marginInline,
    style.marginInlineStart,
    style.marginInlineEnd,
    style.marginLeft,
    style.marginRight,
  ];
  return (
    Math.max(px(style.width), style.minWidth ? px(style.minWidth) : 0) +
    sum(margins.filter(Boolean).map(px))
  );
}

function widthNeededBy(cell: HTMLElement): number {
  const controls = [...cell.querySelectorAll("a, button, [role=checkbox]")];
  const row = controls[0]?.parentElement;
  const gap = controls.length > 1 && row ? px(getComputedStyle(row).gap) : 0;
  const { paddingInline, paddingInlineStart, paddingInlineEnd, paddingLeft, paddingRight } =
    getComputedStyle(cell);
  const paddings = [paddingInline, paddingInlineStart, paddingInlineEnd, paddingLeft, paddingRight];
  return (
    Math.max(...paddings.filter(Boolean).map(px)) +
    sum(controls.map(widthOf)) +
    gap * Math.max(controls.length - 1, 0)
  );
}

function fixedColumnsOf(title: string) {
  const row = screen.getByText(title).closest("tr");
  const table = row?.closest("table");
  if (!row || !table) throw new Error(`${title} is in no table`);
  const style = document.createElement("style");
  style.textContent = utilities.build(
    [...table.querySelectorAll("[class]")].flatMap((element) => [...element.classList]),
  );
  document.head.append(style);
  return [...table.querySelectorAll<HTMLElement>(":scope > thead th")]
    .filter((header) => !header.querySelector("[data-slot=column-resize-handle]"))
    .map((header) => {
      const id = header.dataset["col"] ?? "";
      const cell = row.querySelector<HTMLElement>(`:scope > td[data-col="${id}"]`);
      if (!cell) throw new Error(`The row has no ${id} cell`);
      return { id, width: px(getComputedStyle(header).width), needs: widthNeededBy(cell) };
    });
}

function expectRoomFor(title: string, ids: readonly string[]): void {
  const columns = fixedColumnsOf(title);
  expect(columns.map(({ id }) => id)).toEqual([...ids]);
  const tooNarrow = columns
    .filter(({ width, needs }) => width < needs)
    .map(
      ({ id, width, needs }) =>
        `The "${id}" column is ${width}px wide and its padding and controls need ${needs}px. The next cell covers the rest and takes its clicks, so raise the column's size.`,
    );
  expect(tooNarrow).toEqual([]);
}

describe("a column that cannot be resized has room for its padding and its controls", () => {
  test.each(["table", "compact"])("in the Orders %s view", async (view) => {
    localStorage.setItem("orders:viewMode", JSON.stringify(view));
    await renderAppRoute("/orders", ARRANGED_PAGES, queryClient);
    await screen.findByText("First");
    expectRoomFor("First", ["select", "drag", "expand", "actions"]);
  });

  test.each(["table", "compact"])("in the Collection %s view", async (view) => {
    localStorage.setItem("collection:viewMode", JSON.stringify(view));
    await renderAppRoute("/collection", ARRANGED_PAGES, queryClient);
    await screen.findByText("Alpha");
    expectRoomFor("Alpha", ["select", "drag", "actions"]);
  });

  test("on an Order's own page", async () => {
    await renderAppRoute("/orders_/First", ARRANGED_PAGES, queryClient);
    await screen.findByText("Alpha");
    expectRoomFor("Alpha", ["select", "drag", "actions"]);
  });

  test("in the items of an expanded Order", async () => {
    localStorage.setItem("orders:viewMode", JSON.stringify("table"));
    await renderAppRoute("/orders", ARRANGED_PAGES, queryClient);
    await screen.findByText("First");
    const [expand] = screen.getAllByRole("button", { name: "Expand row" });
    if (!expand) throw new Error("No Order can be expanded");
    await userEvent.click(expand);
    await screen.findByText("Alpha");
    expectRoomFor("Alpha", ["select", "actions"]);
  });
});
