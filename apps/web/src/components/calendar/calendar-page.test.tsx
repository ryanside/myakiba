import { describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import { WishlistToggleButton } from "@/components/wishlist/wishlist-toggle-button";
import type { CalendarOrder, WishlistRelease } from "@/queries/calendar";
import { openCalendarPage } from "../../../test/calendar-page";
import type { CalendarAnswer } from "../../../test/calendar-page";

const order = (title: string, paid: boolean, total: number): CalendarOrder => ({
  orderId: title,
  title,
  shop: "AmiAmi",
  status: "Ordered",
  paid,
  releaseDate: { start: "2026-11-18", precision: "day" },
  itemCount: 1,
  images: [],
  total,
});
const paidOrder = order("Paid Order", true, 100_000);
const unpaidOrder = order("Unpaid Order", false, 250_000);

const wished = (title: string, releaseDate: WishlistRelease["releaseDate"]): WishlistRelease => ({
  releaseId: title,
  itemId: title,
  itemExternalId: null,
  title,
  image: null,
  category: "Prepainted",
  price: null,
  priceCurrency: null,
  releaseDate,
});
const wishedDay = wished("Wished Day", { start: "2026-11-18", precision: "day" });
const wishedMonth = wished("Wished Month", { start: "2026-11-01", precision: "month" });

function answer(url: URL): CalendarAnswer {
  const inNovember = url.searchParams.get("month") === "11";
  const paid = url.searchParams.get("paid");
  const orders = inNovember
    ? [paidOrder, unpaidOrder].filter((row) => paid === null || String(row.paid) === paid)
    : [];
  const sum = (rows: readonly CalendarOrder[]) => rows.reduce((total, row) => total + row.total, 0);
  switch (url.pathname) {
    case "/api/calendar/months":
      return [{ year: 2026, month: 11, count: 2, images: [] }];
    case "/api/calendar/money":
      return {
        orderCount: orders.length,
        orderTotal: sum(orders),
        unpaidCosts: sum(orders.filter((row) => !row.paid)),
      };
    case "/api/calendar/wishlist":
      return inNovember ? [wishedMonth, wishedDay] : [];
    default: {
      const month = { month: Number(url.searchParams.get("month")), year: 2026 };
      return url.searchParams.get("view") === "orders"
        ? { view: "orders", ...month, orders }
        : { view: "items", ...month, items: inNovember ? [wishedDay] : [] };
    }
  }
}

const open = (search = "") => openCalendarPage(`?month=11&year=2026${search}`, answer);
const failure = () => Response.json({ error: "No answer" }, { status: 500 });
const amount = (label: string) =>
  [...document.querySelectorAll("dt")].find((term) => term.textContent === label)
    ?.nextElementSibling?.textContent;
const isMarked = (title: HTMLElement) => title.closest("li")?.textContent?.includes("Wishlist");
const pathsOf = (requests: readonly URL[]) => requests.map((url) => url.pathname).toSorted();

describe("the month's money", () => {
  test("shows the month's Order Total and Unpaid Costs on the Items tab", async () => {
    const { requests } = await open();

    await waitFor(() => expect(amount("Order Total")).toBe("$3,500.00"));
    expect(amount("Unpaid Costs")).toBe("$2,500.00");
    expect(pathsOf(requests)).toEqual([
      "/api/calendar",
      "/api/calendar/money",
      "/api/calendar/months",
    ]);
  });

  test("shows nothing for a month with no Orders", async () => {
    const user = userEvent.setup();
    await open("&view=orders");
    await waitFor(() => expect(amount("Order Total")).toBeDefined());

    await user.click(screen.getByRole("button", { name: "Next month" }));

    await screen.findByText("No orders releasing this month");
    await waitFor(() => expect(amount("Order Total")).toBeUndefined());
    expect(amount("Unpaid Costs")).toBeUndefined();
  });
});

describe("the Paid filter", () => {
  test("narrows the Orders and the money, lives in the URL and stays across months", async () => {
    const user = userEvent.setup();
    const { router } = await open("&view=orders");
    await screen.findByText("Paid Order");

    await user.click(screen.getByRole("button", { name: "Unpaid" }));

    await waitFor(() => expect(amount("Order Total")).toBe("$2,500.00"));
    expect(screen.queryByText("Paid Order")).toBeNull();
    expect(screen.getAllByText("Unpaid Order").length).toBeGreaterThan(0);
    expect(router.state.location.search).toMatchObject({ paid: false });

    await user.click(screen.getByRole("button", { name: "Next month" }));

    await screen.findByText("No unpaid orders releasing this month");
    expect(router.state.location.search).toMatchObject({ month: 12, paid: false });

    await user.click(screen.getByRole("button", { name: "All" }));

    await screen.findByText("No orders releasing this month");
    expect(router.state.location.search).not.toHaveProperty("paid");
  });
});

describe("Wishlist releases", () => {
  test("stay hidden and unread until the Wishlist toggle asks for them, then show beside the Orders", async () => {
    const user = userEvent.setup();
    const { requests, router } = await open("&view=orders");
    await screen.findByText("Paid Order");
    expect(screen.queryByText("Wished Day")).toBeNull();
    expect(pathsOf(requests)).not.toContain("/api/calendar/wishlist");

    await user.click(screen.getByRole("button", { name: "Wishlist" }));

    const title = await screen.findByText("Wished Day");
    expect(isMarked(title)).toBe(true);
    expect(isMarked(screen.getByText("Paid Order"))).toBe(false);
    expect(router.state.location.search).toMatchObject({ wishlist: true });
    expect(amount("Order Total")).toBe("$3,500.00");

    await user.click(screen.getByRole("button", { name: "Wishlist" }));

    await waitFor(() => expect(screen.queryByText("Wished Day")).toBeNull());
    expect(router.state.location.search).not.toHaveProperty("wishlist");
  });

  test("count on their day, and one known only to its month counts on no day", async () => {
    await open("&view=orders&wishlist=true");

    await screen.findByText("Wished Month");
    expect(screen.getByRole("button", { name: /2026-11-18/u }).getAttribute("aria-label")).toBe(
      "filter 2026-11-18 (3 releases, 1 on your Wishlist)",
    );
    expect(screen.queryByRole("button", { name: /2026-11-01/u })).toBeNull();
  });

  test("that the Items tab already lists show once, marked", async () => {
    await open("&wishlist=true");

    await screen.findByText("Wished Month");
    expect(screen.getAllByText("Wished Day").map(isMarked)).toEqual([true]);
  });

  test("that load late keep the month's own releases back, so no card moves", async () => {
    const wishes = Promise.withResolvers<readonly WishlistRelease[]>();
    await openCalendarPage("?month=11&year=2026&view=orders&wishlist=true", (url) =>
      url.pathname === "/api/calendar/wishlist" ? wishes.promise : answer(url),
    );
    await screen.findByRole("button", { name: /2026-11-18/u });
    expect(screen.queryByText("Paid Order")).toBeNull();

    wishes.resolve([wishedDay]);

    await screen.findByText("Wished Day");
    expect(screen.queryAllByText("Paid Order")).not.toBeEmpty();
  });

  test("that fail to load leave the month's own releases on the page", async () => {
    await openCalendarPage("?month=11&year=2026&view=orders&wishlist=true", (url) =>
      url.pathname === "/api/calendar/wishlist" ? failure() : answer(url),
    );

    await screen.findByText(/^Failed to load calendar/u);
    expect(screen.queryAllByText("Paid Order")).not.toBeEmpty();
  });

  test("are read again once an Item is starred or unstarred", async () => {
    const user = userEvent.setup();
    let starred = false;
    const { queryClient } = await openCalendarPage(
      "?month=11&year=2026&view=orders&wishlist=true",
      (url, method) => {
        if (url.pathname === "/api/wishlist/wished-day") {
          starred = method === "PUT";
          return null;
        }
        if (url.pathname === "/api/calendar/months")
          return [{ year: 2026, month: 11, count: starred ? 4 : 3, images: [] }];
        if (url.pathname === "/api/calendar/wishlist")
          return starred ? [wishedMonth, wishedDay] : [wishedMonth];
        return answer(url);
      },
    );
    const star = (isWishlisted: boolean) => (
      <QueryClientProvider client={queryClient}>
        <WishlistToggleButton itemId="wished-day" itemExternalId={1} isWishlisted={isWishlisted} />
      </QueryClientProvider>
    );
    const { rerender } = render(star(false));
    await screen.findByText("Wished Month");
    await screen.findByRole("button", { name: "November 2026, 3 releases" });
    expect(screen.queryByText("Wished Day")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Add to Wishlist" }));

    await screen.findByText("Wished Day");
    await screen.findByRole("button", { name: "November 2026, 4 releases" });

    rerender(star(true));
    await user.click(screen.getByRole("button", { name: "Remove from Wishlist" }));

    await waitFor(() => expect(screen.queryByText("Wished Day")).toBeNull());
    await screen.findByRole("button", { name: "November 2026, 3 releases" });
    expect(screen.getAllByText("Wished Month").length).toBeGreaterThan(0);
  });
});

const summary = (
  year: number,
  month: number,
  count: number,
  images: readonly string[] = [],
): CalendarMonthSummary => ({ year, month, count, images });

/** A collector with `months` of releases, each of whose months shows `cards` releases on its 18th. */
const openYear = (search: string, months: readonly CalendarMonthSummary[], cards = 1) =>
  openCalendarPage(search, (url) => {
    const month = Number(url.searchParams.get("month"));
    const year = Number(url.searchParams.get("year"));
    const isFull = months.some((one) => one.month === month && one.year === year);
    const day = `${year}-${String(month).padStart(2, "0")}-18`;
    const titles = isFull
      ? Array.from({ length: cards }, (_, index) => `Release ${index + 1} of ${month}/${year}`)
      : [];
    switch (url.pathname) {
      case "/api/calendar/months":
        return months;
      case "/api/calendar/money":
        return { orderCount: 0, orderTotal: 0, unpaidCosts: 0 };
      case "/api/calendar/wishlist":
        return [];
      default:
        return url.searchParams.get("view") === "orders"
          ? { view: "orders", month, year, orders: titles.map((title) => order(title, false, 100)) }
          : {
              view: "items",
              month,
              year,
              items: titles.map((title) => wished(title, { start: day, precision: "day" })),
            };
    }
  });
const strip = () => screen.getByRole("group", { name: "Months" });
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("the year strip", () => {
  test("names every month with its releases, shows their pictures and opens the one pressed", async () => {
    const user = userEvent.setup();
    const { router } = await openYear("?month=4&year=2027", [
      summary(2026, 12, 9),
      summary(2027, 4, 14, ["/a.jpg", "/b.jpg"]),
      summary(2027, 5, 1),
    ]);
    await screen.findByRole("button", { name: "April 2027, 14 releases" });

    const months = within(strip()).getAllByRole("button");
    expect(months.map((month) => month.getAttribute("aria-label")).slice(2, 6)).toEqual([
      "March 2027, no releases",
      "April 2027, 14 releases",
      "May 2027, 1 release",
      "June 2027, no releases",
    ]);
    expect(months).toHaveLength(12);
    expect([...strip().querySelectorAll("img")].map((cover) => cover.getAttribute("src"))).toEqual([
      "/a.jpg",
      "/b.jpg",
    ]);
    expect(months.filter((month) => month.hasAttribute("aria-current"))).toEqual([
      screen.getByRole("button", { name: /^April/u }),
    ]);

    await user.click(screen.getByRole("button", { name: /^May/u }));

    await screen.findByText("Release 1 of 5/2027");
    expect(heading()).toBe("May 2027");
    expect(router.state.location.search).toMatchObject({ month: 5, year: 2027 });
  });

  test("counts Orders, or releases once the Wishlist joins them", async () => {
    const user = userEvent.setup();
    await openYear("?view=orders&month=4&year=2027", [summary(2027, 4, 2), summary(2027, 5, 1)]);
    await screen.findByRole("button", { name: "April 2027, 2 orders" });
    await screen.findByRole("button", { name: "May 2027, 1 order" });

    await user.click(screen.getByRole("button", { name: "Wishlist" }));

    await screen.findByRole("button", { name: "April 2027, 2 releases" });
  });

  test("shows its months before their counts arrive", async () => {
    const counts = Promise.withResolvers<readonly CalendarMonthSummary[]>();
    await openCalendarPage("?month=4&year=2027", (url) =>
      url.pathname === "/api/calendar/months" ? counts.promise : answer(url),
    );

    await screen.findByRole("button", { name: "April 2027" });
    expect(within(strip()).getAllByRole("button")).toHaveLength(12);
    counts.resolve([]);
    await screen.findByRole("button", { name: "April 2027, no releases" });
  });
});

describe("Today", () => {
  test("goes back to the current month, and is off there", async () => {
    const user = userEvent.setup();
    const now = new Date();
    await openYear("?month=4&year=2020", [summary(2020, 4, 1)]);
    await screen.findByText("Release 1 of 4/2020");

    await user.click(screen.getByRole("button", { name: "Today" }));

    const today = now.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    await waitFor(() => expect(heading()).toBe(today));
    expect(screen.getByRole("button", { name: "Today" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("a month with no releases", () => {
  test("shows the first five releases of the next month that has some, and goes there", async () => {
    const user = userEvent.setup();
    const { router } = await openYear(
      "?month=3&year=2027",
      [summary(2026, 11, 7), summary(2027, 4, 7), summary(2027, 6, 7)],
      7,
    );

    await screen.findByText("Nothing releasing this month");
    await screen.findByRole("heading", { name: "Next up in April" });
    await screen.findByText("Release 5 of 4/2027");
    expect(screen.queryByText("Release 6 of 4/2027")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Go to April" }));

    await screen.findByText("Release 7 of 4/2027");
    expect(heading()).toBe("April 2027");
    expect(router.state.location.search).toMatchObject({ month: 4, year: 2027 });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^April 2027/u }));
  });

  test.each([
    ["with its Orders' money", () => [summary(2026, 11, 2)], "Most recent in November"],
    ["when the other months fail to load", failure, undefined],
  ])("says so %s", async (_, months, nearest) => {
    await openCalendarPage("?month=12&year=2026", (url) => {
      if (url.pathname === "/api/calendar/months") return months();
      if (url.pathname === "/api/calendar/money")
        return { orderCount: 1, orderTotal: 5000, unpaidCosts: 0 };
      return answer(url);
    });

    await screen.findByText("Nothing releasing this month");
    expect(amount("Order Total")).toBe("$50.00");
    if (nearest) await screen.findByRole("heading", { name: nearest });
  });

  test("names the year of a next month in another one", async () => {
    await openYear("?month=3&year=2027", [summary(2028, 1, 1)]);

    await screen.findByRole("heading", { name: "Next up in January 2028" });
    await screen.findByText("Release 1 of 1/2028");
  });

  test("shows the most recent month when nothing comes later", async () => {
    await openYear("?month=3&year=2027", [summary(2026, 2, 1), summary(2026, 11, 1)]);

    await screen.findByRole("heading", { name: "Most recent in November 2026" });
    await screen.findByText("Release 1 of 11/2026");
    expect(screen.getByRole("button", { name: "Go to November 2026" })).not.toBeNull();
  });

  test.each([
    ["", "No releases yet", "Items show here on their release date."],
    ["&view=orders", "No orders with a release date", "Orders show here on their release date."],
  ])(
    "with none at all%s, says what puts one here and links to Add",
    async (search, title, text) => {
      await openYear(`?month=3&year=2027${search}`, []);

      await screen.findByRole("heading", { name: title });
      expect(screen.queryByText(text)).not.toBeNull();
      expect(screen.queryByText(/this month/u)).toBeNull();
      expect(
        screen.getByRole("link", { name: "Add items" }).getAttribute("href")?.startsWith("/add"),
      ).toBe(true);
    },
  );

  test.each([
    ["&paid=true", "No paid releases"],
    ["&paid=false", "No unpaid releases"],
    ["&paid=false&view=orders", "No unpaid orders with a release date"],
  ])("with none at all under %s, names the filter", async (search, title) => {
    await openYear(`?month=3&year=2027${search}`, []);

    await screen.findByRole("heading", { name: title });
    expect(screen.queryByRole("link", { name: "Add items" })).toBeNull();
  });
});
