import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { searchSchema as ordersSearchSchema } from "@myakiba/contracts/orders/schema";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { order } from "../../test/order";
import { answerOrders } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

let queryClient = new QueryClient();

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

function page<T>(rows: readonly T[], url: URL, titleOf: (row: T) => string) {
  const search = url.searchParams.get("search") ?? "";
  const matches = rows.filter((row) => titleOf(row).includes(search));
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? matches.length);
  return { items: matches.slice(offset, offset + limit), totalCount: matches.length };
}

async function renderPage(url: string) {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  localStorage.setItem("orders:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderAppRoute(
    url,
    [
      {
        path: "/collection",
        component: CollectionDataGrid,
        validateSearch: collectionSearchSchema,
      },
      { path: "/orders", component: OrdersDataGrid, validateSearch: ordersSearchSchema },
    ],
    queryClient,
  );
  return userEvent.setup({ delay: null });
}

const ids = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}-${String(index).padStart(2, "0")}`);

const rowOf = (title: string) => {
  const row = screen.getByText(title).closest("tr");
  if (!row) throw new Error(`no row holds ${title}`);
  return row;
};

async function select(user: ReturnType<typeof userEvent.setup>, ...titles: string[]) {
  for (const title of titles) {
    await user.click(within(rowOf(title)).getByRole("checkbox", { name: "Select row" }));
  }
}

const isShown = (title: string) => screen.queryAllByText(title).length > 0;
const actionBar = () => screen.getByRole("toolbar").textContent ?? "";
const footer = () => screen.getByText(/row\(s\) selected/).textContent;
const ordersFooter = () => screen.getByText(/ orders?$/, { selector: "p" }).textContent;
const itemsFooter = () =>
  screen.queryByText((_, element) => /^\d+ of \d+ selected$/.test(element?.textContent ?? ""), {
    selector: "span",
  })?.textContent;

function serveCollection() {
  const rows = ids("co", 30).map((id) => collectionItem({ id, itemTitle: id }));
  stubFetch((request) =>
    Response.json({
      ...page(rows, new URL(request.url), (row) => row.itemTitle),
      totalValue: 0,
      totalItemsThisMonth: 0,
    }),
  );
}

function serveOrders() {
  const rows = ids("od", 60).map((orderId) => ({ ...order, orderId, title: orderId }));
  stubFetch((request) => answerOrders(new URL(request.url), rows));
}

describe("the selection footer counts every selected row, not only the page's", () => {
  test("on the Collection page", async () => {
    serveCollection();
    const user = await renderPage("/collection");
    await screen.findByText("co-00");
    await select(user, "co-00", "co-01", "co-02");
    expect(actionBar()).toContain("3 items selected");
    expect(footer()).toBe("3 row(s) selected");

    await user.click(screen.getByRole("button", { name: "Go to next page" }));
    await screen.findByText("co-24");
    expect(actionBar()).toContain("3 items selected");
    expect(footer()).toBe("3 row(s) selected");
  });

  test("on the Orders page, where Select all takes every match and not only the rows in the page", async () => {
    serveOrders();
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    expect(ordersFooter()).toBe("60 orders");
    await select(user, "od-00", "od-01", "od-02");
    expect(actionBar()).toContain("3 orders selected");
    expect(ordersFooter()).toBe("3 selected · 60 orders");

    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(isShown("od-59")).toBe(false);
    expect(actionBar()).toContain("60 orders selected");
    expect(ordersFooter()).toBe("60 selected · 60 orders");

    await user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(ordersFooter()).toBe("60 orders");
  });

  test("on the Orders page past the most Orders a list holds", async () => {
    const rows = ids("od", 3).map((orderId) => ({ ...order, orderId, title: orderId }));
    stubFetch(async (request) => {
      const answered = answerOrders(new URL(request.url), rows);
      return Response.json({ ...(await answered.json()), totalCount: 20_003 });
    });
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    expect(ordersFooter()).toBe("First 3 of 20,003 orders");
    await select(user, "od-00");
    expect(ordersFooter()).toBe("1 selected · First 3 of 20,003 orders");
  });

  test("in an Order's items", async () => {
    const items = ids("co", 14).map((id): OrderItem => {
      const {
        itemScale: _scale,
        createdAt: _created,
        updatedAt: _updated,
        ...item
      } = collectionItem({ id, orderId: "od-alpha", itemTitle: id, status: "Ordered" });
      return item;
    });
    stubFetch((request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/orders/od-alpha/items")
        return Response.json(page(items, url, (item) => item.itemTitle));
      return answerOrders(url, [
        { ...order, orderId: "od-alpha", title: "Alpha", itemCount: items.length },
      ]);
    });
    const user = await renderPage("/orders");
    await screen.findByText("Alpha");
    await user.click(within(rowOf("Alpha")).getByRole("button", { name: "Expand row" }));
    await screen.findByText("co-00");
    await select(user, "co-00", "co-01", "co-02");
    expect(actionBar()).toContain("3 items selected");
    expect(itemsFooter()).toBe("3 of 14 selected");

    const [itemsNextPage] = screen.getAllByRole("button", { name: "Go to next page" });
    if (!itemsNextPage) throw new Error("the Order's items have no next page button");
    await user.click(itemsNextPage);
    await screen.findByText("co-12");
    expect(actionBar()).toContain("3 items selected");
    expect(itemsFooter()).toBe("3 of 14 selected");
  });
});

describe("the selection footer keeps counting rows a search hides", () => {
  test("on the Collection page", async () => {
    serveCollection();
    const user = await renderPage("/collection");
    await screen.findByText("co-00");
    await select(user, "co-00", "co-01", "co-02");
    await user.type(screen.getByRole("textbox", { name: "Search Collection" }), "co-00");
    await waitFor(() => expect(isShown("co-01")).toBe(false));
    expect(actionBar()).toContain("3 items selected");
    expect(footer()).toBe("3 row(s) selected");
  });

  test("on the Orders page", async () => {
    serveOrders();
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await select(user, "od-00", "od-01", "od-02");
    await user.type(screen.getByRole("textbox", { name: "Search Orders" }), "od-00");
    await waitFor(() => expect(isShown("od-01")).toBe(false));
    expect(actionBar()).toContain("3 orders selected · 2 filtered out");
    expect(ordersFooter()).toBe("3 selected · 1 order");

    await user.clear(screen.getByRole("textbox", { name: "Search Orders" }));
    await waitFor(() => expect(isShown("od-01")).toBe(true));
    expect(actionBar()).not.toContain("filtered out");
  });

  test("on the Orders page, but calls no Order filtered out when the list holds only some matches", async () => {
    const rows = ids("od", 3).map((orderId) => ({ ...order, orderId, title: orderId }));
    stubFetch(async (request) => {
      const url = new URL(request.url);
      const answered = answerOrders(url, rows);
      if (url.pathname !== "/api/orders/ids" || !url.searchParams.get("search")) return answered;
      return Response.json({ ...(await answered.json()), totalCount: 20_003 });
    });
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await select(user, "od-00", "od-01");
    await user.type(screen.getByRole("textbox", { name: "Search Orders" }), "od-00");
    await waitFor(() => expect(ordersFooter()).toBe("2 selected · First 1 of 20,003 orders"));
    expect(actionBar()).toContain("2 orders selected");
    expect(actionBar()).not.toContain("filtered out");
  });

  test("on the Orders page, but calls no Order filtered out while its delete saves", async () => {
    const rows = ids("od", 3).map((orderId) => ({ ...order, orderId, title: orderId }));
    const deleted = Promise.withResolvers<Response>();
    stubFetch((request) =>
      request.method === "DELETE" ? deleted.promise : answerOrders(new URL(request.url), rows),
    );
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await select(user, "od-00", "od-01");
    await user.click(screen.getByRole("button", { name: "Delete Orders" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(isShown("od-01")).toBe(false));
    // The open dialog hides the bar from the accessibility tree, not from sight.
    const bar = screen.getByRole("toolbar", { hidden: true });
    expect(bar.textContent).toContain("2 orders selected");
    expect(bar.textContent).not.toContain("filtered out");
    deleted.resolve(new Response("Failed", { status: 500 }));
    await waitFor(() => expect(isShown("od-01")).toBe(true));
  });
});

describe("the selection on the Orders page holds only Orders the collector chose and still has", () => {
  const selectAll = () => screen.getByRole("checkbox", { name: "Select all" });
  const named = (prefix: string, count: number) =>
    ids(prefix, count).map((orderId) => ({ ...order, orderId, title: orderId }));

  test("Select all waits for the ids of a new search, and takes only those", async () => {
    const rows = [...named("red", 60), ...named("blue", 60)];
    const blueAnswers = Promise.withResolvers<null>();
    let isBlueAsked = false;
    stubFetch(async (request) => {
      const url = new URL(request.url);
      if (url.searchParams.get("search") === "blue") {
        isBlueAsked = true;
        await blueAnswers.promise;
      }
      return answerOrders(url, rows);
    });
    const user = await renderPage("/orders?search=red");
    await screen.findByText("red-00");
    await user.click(selectAll());
    expect(selectAll().getAttribute("aria-checked")).toBe("true");
    await user.click(selectAll());

    fireEvent.change(screen.getByRole("textbox", { name: "Search Orders" }), {
      target: { value: "blue" },
    });
    await waitFor(() => expect(isBlueAsked).toBe(true));
    await select(user, "red-00");
    await user.click(selectAll());
    expect({
      footer: ordersFooter(),
      checked: selectAll().getAttribute("aria-checked"),
      disabled: selectAll().getAttribute("aria-disabled"),
    }).toEqual({ footer: "1 selected · 60 orders", checked: "false", disabled: "true" });

    blueAnswers.resolve(null);
    await screen.findByText("blue-00");
    await user.click(selectAll());
    expect(actionBar()).toContain("61 orders selected · 1 filtered out");
  });

  test("an Order that was deleted elsewhere leaves the selection once the whole list is read", async () => {
    let rows = named("od", 3);
    stubFetch((request) => answerOrders(new URL(request.url), rows));
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await user.click(selectAll());
    rows = rows.slice(1);
    await queryClient.invalidateQueries({ queryKey: ["orders"] });
    await waitFor(() => expect(isShown("od-00")).toBe(false));
    expect(actionBar()).toContain("2 orders selected");
    expect(actionBar()).not.toContain("filtered out");
  });

  test("an Order that a list cut at its limit leaves out stays selected", async () => {
    let rows = named("od", 3);
    stubFetch(async (request) => {
      const answered = answerOrders(new URL(request.url), rows);
      return Response.json({ ...(await answered.json()), totalCount: 20_003 });
    });
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await select(user, "od-00", "od-01");
    rows = rows.slice(1);
    await queryClient.invalidateQueries({ queryKey: ["orders"] });
    await waitFor(() => expect(isShown("od-00")).toBe(false));
    expect(actionBar()).toContain("2 orders selected");
  });

  test("an Order made elsewhere and found by a search stays selected in an older list of every Order", async () => {
    let rows = named("od", 3);
    stubFetch((request) => answerOrders(new URL(request.url), rows));
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    rows = [...rows, ...named("new", 1)];
    const search = screen.getByRole("textbox", { name: "Search Orders" });
    await user.type(search, "new");
    await screen.findByText("new-00");
    await select(user, "new-00");
    await user.clear(search);
    await screen.findByText("od-00");
    expect(actionBar()).toContain("1 order selected");
  });

  test("Delete sends every selected Order, not only the rows that came first", async () => {
    const rows = named("od", 60);
    const sent: unknown[] = [];
    stubFetch(async (request) => {
      if (request.method !== "DELETE") return answerOrders(new URL(request.url), rows);
      sent.push(await request.json());
      return new Response("Failed", { status: 500 });
    });
    const user = await renderPage("/orders");
    await screen.findByText("od-00");
    await user.click(selectAll());
    await user.click(screen.getByRole("button", { name: "Delete Orders" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(sent).toEqual([{ orderIds: ids("od", 60) }]));
  });
});
