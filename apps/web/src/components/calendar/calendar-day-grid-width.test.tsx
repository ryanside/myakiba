import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, screen } from "@testing-library/react";
import type { CalendarResponse } from "@/queries/calendar";
import { openCalendarPage } from "../../../test/calendar-page";

const PHONE_WIDTH = 767;
const TABLET_WIDTH = 768;

const release = {
  itemId: "item",
  itemExternalId: null,
  image: null,
  category: "Prepainted" as const,
  price: null,
  priceCurrency: null,
};

const items: CalendarResponse = {
  view: "items",
  month: 11,
  year: 2026,
  items: [
    {
      ...release,
      releaseId: "release-month",
      title: "Figure Month",
      releaseDate: { start: "2026-11-01", precision: "month" },
    },
    {
      ...release,
      releaseId: "release-day",
      title: "Figure Day",
      releaseDate: { start: "2026-11-18", precision: "day" },
    },
  ],
};

const orders: CalendarResponse = {
  view: "orders",
  month: 11,
  year: 2026,
  orders: [
    {
      orderId: "order-month",
      title: "Order Month",
      shop: "AmiAmi",
      status: "Ordered",
      paid: false,
      releaseDate: { start: "2026-11-01", precision: "month" },
      itemCount: 1,
      images: [],
      total: 0,
    },
    {
      orderId: "order-day",
      title: "Order Day",
      shop: "AmiAmi",
      status: "Ordered",
      paid: false,
      releaseDate: { start: "2026-11-18", precision: "day" },
      itemCount: 1,
      images: [],
      total: 0,
    },
  ],
};

afterEach(() => {
  cleanup();
  window.happyDOM.setInnerWidth(1024);
});

async function openCalendar(search: string): Promise<void> {
  await openCalendarPage(`?month=11&year=2026${search}`, (url) => {
    if (url.pathname === "/api/calendar/money") {
      return { orderCount: 0, orderTotal: 0, unpaidCosts: 0 };
    }
    return url.searchParams.get("view") === "orders" ? orders : items;
  });
}

function showsDayGrid(): boolean {
  return screen.queryByRole("button", { name: /2026-11-18/ }) !== null;
}

describe.each([
  ["items", "", "Figure Month", "Figure Day"],
  ["orders", "&view=orders", "Order Month", "Order Day"],
])("the Calendar's %s view", (_view, viewSearch, monthOnly, dayDated) => {
  test("at phone width lists the month's releases with no day grid above them", async () => {
    window.happyDOM.setInnerWidth(PHONE_WIDTH);
    await openCalendar(viewSearch);

    await screen.findByText(monthOnly);
    expect(screen.queryByText(dayDated) !== null).toBe(true);
    expect(showsDayGrid()).toBe(false);
  });

  test("from tablet width shows the day grid with the list", async () => {
    window.happyDOM.setInnerWidth(TABLET_WIDTH);
    await openCalendar(viewSearch);

    await screen.findByText(monthOnly);
    expect(screen.queryByText(dayDated) !== null).toBe(true);
    expect(showsDayGrid()).toBe(true);
  });

  test("a day picked on the grid narrows the list only while the grid shows", async () => {
    window.happyDOM.setInnerWidth(TABLET_WIDTH);
    await openCalendar(`${viewSearch}&days=18`);

    await screen.findByText(dayDated);
    expect(showsDayGrid()).toBe(true);
    expect(screen.queryByText(monthOnly) === null).toBe(true);

    act(() => {
      window.happyDOM.setInnerWidth(PHONE_WIDTH);
    });
    expect(showsDayGrid()).toBe(false);
    expect(screen.queryByText(monthOnly) !== null).toBe(true);
    expect(screen.queryByText(dayDated) !== null).toBe(true);

    act(() => {
      window.happyDOM.setInnerWidth(TABLET_WIDTH);
    });
    expect(showsDayGrid()).toBe(true);
    expect(screen.queryByText(dayDated) !== null).toBe(true);
    expect(screen.queryByText(monthOnly) === null).toBe(true);
  });
});
