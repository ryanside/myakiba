import { afterEach, describe, expect, test } from "bun:test";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CalendarResponse } from "@/queries/calendar";
import { openCalendarPage } from "../../../test/calendar-page";
import { CalendarDayPicker } from "./calendar-day-picker";

const PHONE_WIDTH = 767;
const TABLET_WIDTH = 768;

const DATES = {
  Month: { start: "2026-11-01", precision: "month" },
  First: { start: "2026-11-01", precision: "day" },
  Day: { start: "2026-11-18", precision: "day" },
} as const;

const items: CalendarResponse = {
  view: "items",
  month: 11,
  year: 2026,
  items: Object.entries(DATES).map(([name, releaseDate]) => ({
    releaseId: name,
    itemId: name,
    itemExternalId: null,
    title: `Figure ${name}`,
    image: `/${name}.jpg`,
    category: "Prepainted",
    price: null,
    priceCurrency: null,
    releaseDate,
  })),
};

const orders: CalendarResponse = {
  view: "orders",
  month: 11,
  year: 2026,
  orders: Object.entries(DATES).map(([name, releaseDate]) => ({
    orderId: name,
    title: `Order ${name}`,
    shop: "AmiAmi",
    status: "Ordered",
    paid: false,
    releaseDate,
    itemCount: 2,
    images: [`/${name}-1.jpg`, `/${name}-2.jpg`],
    total: 0,
  })),
};

afterEach(() => {
  window.happyDOM.setInnerWidth(1024);
});

const openCalendar = (search: string) =>
  openCalendarPage(`?month=11&year=2026${search}`, (url) => {
    switch (url.pathname) {
      case "/api/calendar/money":
        return { orderCount: 0, orderTotal: 0, unpaidCosts: 0 };
      case "/api/calendar/months":
        return [{ year: 2026, month: 11, count: 3, images: [] }];
      default:
        return url.searchParams.get("view") === "orders" ? orders : items;
    }
  });

const days = () => screen.queryByRole("group", { name: "Days" });
const pressable = () =>
  within(screen.getByRole("group", { name: "Days" }))
    .queryAllByRole("button")
    .map((day) => day.getAttribute("aria-label"));
const shelf = () =>
  [...document.querySelectorAll("ol > li")].map((group) => ({
    caption: group.querySelector("h2")?.textContent,
    titles: [...group.querySelectorAll("h3")].map((title) => title.textContent),
  }));

describe.each([
  ["items", "", "Figure"],
  ["orders", "&view=orders", "Order"],
])("the Calendar's %s view", (_view, search, kind) => {
  test("groups the month by date, and ends with what has no day yet", async () => {
    await openCalendar(search);
    await screen.findByText(`${kind} Day`);

    expect(shelf()).toEqual([
      { caption: "Sun, Nov 1", titles: [`${kind} First`] },
      { caption: "Wed, Nov 18", titles: [`${kind} Day`] },
      { caption: "Sometime in November", titles: [`${kind} Month`] },
    ]);
    expect(pressable()).toEqual(["filter 2026-11-01 (1 release)", "filter 2026-11-18 (1 release)"]);
  });

  test("its pictures wait until they are near the window", async () => {
    await openCalendar(search);
    await screen.findByText(`${kind} Day`);

    const pictures = [...document.querySelectorAll("img")];
    expect(pictures).toHaveLength(kind === "Figure" ? 3 : 6);
    expect(pictures.filter((picture) => picture.getAttribute("loading") !== "lazy")).toEqual([]);
  });

  test("a picked day narrows the shelf only while the days show, which a phone leaves out", async () => {
    window.happyDOM.setInnerWidth(TABLET_WIDTH);
    await openCalendar(`${search}&days=18`);
    await screen.findByText(`${kind} Day`);
    const onlyTheDay = [{ caption: "Wed, Nov 18", titles: [`${kind} Day`] }];
    expect(shelf()).toEqual(onlyTheDay);

    act(() => {
      window.happyDOM.setInnerWidth(PHONE_WIDTH);
    });
    expect(days()).toBeNull();
    expect(shelf()).toHaveLength(3);

    act(() => {
      window.happyDOM.setInnerWidth(TABLET_WIDTH);
    });
    expect(days()).not.toBeNull();
    expect(shelf()).toEqual(onlyTheDay);
  });
});

test("pressing days narrows the shelf to them, and pressing them again shows the month", async () => {
  const user = userEvent.setup();
  const { router } = await openCalendar("");
  await screen.findByText("Figure Day");

  await user.click(screen.getByRole("button", { name: /2026-11-01/u }));

  expect(shelf().map(({ caption }) => caption)).toEqual(["Sun, Nov 1"]);
  expect(router.state.location.search).toMatchObject({ days: [1] });
  const picked = screen.getByRole("button", { name: "selected 2026-11-01 (1 release)" });
  expect(picked.getAttribute("aria-pressed")).toBe("true");

  await user.click(picked);

  expect(shelf()).toHaveLength(3);
  expect(router.state.location.search).not.toHaveProperty("days");
});

test("a selected day with no release says so, and can be cleared", async () => {
  const user = userEvent.setup();
  await openCalendar("&days=5");
  await screen.findByText("No releases on the selected days");

  await user.click(screen.getByRole("button", { name: "selected 2026-11-05 (0 releases)" }));

  await screen.findByText("Figure Day");
  expect(pressable()).toHaveLength(2);
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Days" }));
});

describe("the days in a time zone that skipped one", () => {
  const realTimeZone = process.env.TZ;
  afterEach(() => {
    if (realTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = realTimeZone;
  });

  test.each([
    ["Pacific/Kiritimati", 1994, "31st", "5"],
    ["Pacific/Apia", 2011, "30th", "5"],
  ])("%s shows every day of December %i, its skipped %s too", (timeZone, year, _day, column) => {
    process.env.TZ = timeZone;
    render(
      <CalendarDayPicker
        shown={{ month: 12, year }}
        releases={[]}
        selectedDays={new Set()}
        onToggleDay={() => {}}
      />,
    );

    const shown = [...(days()?.querySelectorAll<HTMLElement>("span:not([aria-hidden])") ?? [])];
    expect(shown.map((day) => day.textContent)).toEqual(
      Array.from({ length: 31 }, (_, index) => String(index + 1)),
    );
    expect(shown[0]?.style.gridColumnStart).toBe(column);
  });
});
