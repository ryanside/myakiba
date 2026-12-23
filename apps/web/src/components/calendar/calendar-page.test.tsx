import { afterEach, describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WishlistToggleButton } from "@/components/wishlist/wishlist-toggle-button";
import type { CalendarOrder, WishlistRelease } from "@/queries/calendar";
import { openCalendarPage } from "../../../test/calendar-page";
import type { CalendarAnswer } from "../../../test/calendar-page";

afterEach(cleanup);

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

/** Answers November 2026 with two Orders and two Wishlist releases, and any other month with nothing. */
function answer(url: URL): CalendarAnswer {
  const inNovember = url.searchParams.get("month") === "11";
  const paid = url.searchParams.get("paid");
  const orders = inNovember
    ? [paidOrder, unpaidOrder].filter((row) => paid === null || String(row.paid) === paid)
    : [];
  const sum = (rows: readonly CalendarOrder[]) => rows.reduce((total, row) => total + row.total, 0);
  switch (url.pathname) {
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
const amount = (label: string) => screen.queryByText(label)?.nextElementSibling?.textContent;
const pathsOf = (requests: readonly URL[]) => requests.map((url) => url.pathname).toSorted();

describe("the month's money", () => {
  test.each([
    ["Items", ""],
    ["Orders", "&view=orders"],
  ])("shows the month's Order Total and Unpaid Costs on the %s tab", async (_tab, search) => {
    const { requests } = await open(search);

    await screen.findByText("Order Total");
    expect(amount("Order Total")).toBe("$3,500.00");
    expect(amount("Unpaid Costs")).toBe("$2,500.00");
    expect(pathsOf(requests)).toEqual(["/api/calendar", "/api/calendar/money"]);
  });

  test("shows nothing for a month with no Orders", async () => {
    const user = userEvent.setup();
    await open("&view=orders");
    await screen.findByText("Order Total");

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

    const row = await screen.findByRole("link", { name: /Wished Day/u });
    expect(row.textContent).toContain("Wishlist");
    expect(router.state.location.search).toMatchObject({ wishlist: true });
    expect(amount("Order Total")).toBe("$3,500.00");

    await user.click(screen.getByRole("button", { name: "Wishlist" }));

    await waitFor(() => expect(screen.queryByText("Wished Day")).toBeNull());
    expect(router.state.location.search).not.toHaveProperty("wishlist");
  });

  test("count on their day, and one known only to its month counts on no day", async () => {
    await open("&view=orders&wishlist=true");

    await screen.findByText("Wished Month");
    const dayCell = (day: string) =>
      screen.getByRole("button", { name: new RegExp(`2026-11-${day}`, "u") });
    expect(dayCell("18").getAttribute("aria-label")).toBe(
      "filter 2026-11-18 (3 releases, 1 on your Wishlist)",
    );
    expect(dayCell("01").getAttribute("aria-label")).toBe("filter 2026-11-01 (0 releases)");
  });

  test("that the Items tab already lists show once, marked", async () => {
    await open("&wishlist=true");

    await screen.findByText("Wished Month");
    const rows = screen.getAllByRole("link", { name: /Wished Day/u });
    expect(rows.map((row) => row.textContent?.includes("Wishlist"))).toEqual([true]);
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
    expect(screen.queryByText("Wished Day")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Add to Wishlist" }));

    await screen.findByText("Wished Day");

    rerender(star(true));
    await user.click(screen.getByRole("button", { name: "Remove from Wishlist" }));

    await waitFor(() => expect(screen.queryByText("Wished Day")).toBeNull());
    expect(screen.getAllByText("Wished Month").length).toBeGreaterThan(0);
  });
});
