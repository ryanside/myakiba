import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import { Route as ItemRoute } from "@/routes/(app)/item_.$externalId";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { answerCollection } from "../../test/collection-list";
import { order as baseOrder } from "../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

let queryClient = new QueryClient();

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const PAGES = [
  {
    path: "/collection",
    component: CollectionDataGrid,
    validateSearch: collectionSearchSchema,
  },
  {
    path: "/orders",
    component: OrdersRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/orders_/$id",
    component: OrderRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/item_/$externalId",
    component: ItemRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
] as const;

const COLLECTION = "/collection";
const ORDERS = "/orders";
const ORDER = "/orders_/od-alpha";
const ITEM = "/item_/1006";

/** An item's fields, or an Order edit. */
type Body = Partial<CollectionItem> & {
  readonly order?: Partial<Order>;
  readonly cascadeOptions?: readonly string[];
};

/** One Order that holds one item. A write waits for its answer, and is saved when that is 200. */
function fakeServer() {
  const item: CollectionItem = collectionItem({
    id: "co-miku",
    orderId: "od-alpha",
    itemExternalId: 1006,
    status: "Owned",
    price: 1000,
    shop: "AmiAmi",
    orderDate: "2026-01-05",
    tags: ["Vocaloid"],
  });
  const order: Order = {
    ...baseOrder,
    orderId: "od-alpha",
    title: "Alpha",
    status: "Owned",
    shippingFee: 0,
    total: 1000,
  };
  const writes: {
    readonly path: string;
    readonly body: Body;
    readonly answer: (status?: number) => Promise<void>;
  }[] = [];
  const reads = { answer: "saved" as "saved" | "error" | "never" };

  const save = (path: string, body: Body) => {
    if (path === "/api/collection/co-miku") {
      Object.assign(item, body);
      order.total = item.price;
      return;
    }
    Object.assign(order, body.order);
    if (body.cascadeOptions?.includes("shop")) item.shop = order.shop;
  };

  stubFetch(async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "PUT") {
      const body = (await request.json()) as Body;
      return new Promise<Response>((resolve) => {
        writes.push({
          path,
          body,
          answer: (status = 200) =>
            act(async () => {
              if (status === 200) save(path, body);
              resolve(new Response("Answered", { status }));
              await Bun.sleep(20);
            }),
        });
      });
    }
    if (reads.answer === "never") return new Promise<Response>(() => {});
    if (reads.answer === "error") return new Response("Failed", { status: 500 });
    if (path.includes("/lists/targets")) return Response.json({ lists: [] });
    if (path.endsWith("/item-releases")) return Response.json([]);
    if (path === "/api/orders/ids" || path === "/api/orders/rows")
      return answerOrders(url, [order]);
    if (readsOrderItems(url)) return answerOrderItems(url, [item]);
    if (path === "/api/orders/od-alpha") return Response.json(order);
    if (path === "/api/item/1006") {
      return Response.json({
        item: {
          id: item.itemId,
          title: item.itemTitle,
          image: null,
          category: null,
          scale: null,
          externalId: 1006,
          releases: [],
          entries: [],
        },
      });
    }
    if (path === "/api/item/1006/orders") return Response.json({ orders: [] });
    if (path === "/api/item/1006/collection") return Response.json({ collection: [item] });
    return answerCollection(url, [item]);
  });

  const write = async (index: number) => {
    await waitFor(() => expect(writes.length).toBeGreaterThan(index));
    const sent = writes[index];
    if (!sent) throw new Error(`write ${index} never reached the server`);
    return sent;
  };
  const answer = async (index: number, status?: number) => {
    const sent = await write(index);
    await sent.answer(status);
  };
  return { item, order, writes, write, answer, reads };
}

async function open(url: string) {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  await renderAppRoute(url, PAGES, queryClient);
  const user = userEvent.setup({ delay: null });
  if (url === ORDERS) await user.click(await screen.findByRole("button", { name: "Expand row" }));
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: /^Edit (collection )?item$/ }).disabled,
    ).toBe(false),
  );
  return user;
}

const readAgain = () => act(() => queryClient.invalidateQueries());

const press = (user: UserEvent, name: string | RegExp) =>
  user.click(screen.getByRole("button", { name }));

async function type(user: UserEvent, trigger: string | RegExp, text: string) {
  await press(user, trigger);
  await user.keyboard(`{Control>}a{/Control}${text}{Enter}`);
}

const shows = (trigger: string) =>
  waitFor(() => expect(screen.getByRole("button", { name: trigger })).toBeTruthy());

describe("an item cell sends the field it edits and no other", () => {
  test.each([
    [
      COLLECTION,
      "Shop",
      (user: UserEvent) => type(user, "AmiAmi, edit Shop", "Solaris"),
      { shop: "Solaris" },
    ],
    [
      COLLECTION,
      "Price",
      (user: UserEvent) => type(user, "$10.00, edit Price", "12.50"),
      { price: 1250 },
    ],
    [ORDER, "Count", (user: UserEvent) => type(user, "1, edit Count", "2"), { count: 2 }],
    [
      ORDER,
      "Price",
      (user: UserEvent) => type(user, "$10.00, edit Price", "12.50"),
      { price: 1250 },
    ],
  ] as const)("on %s, %s", async (url, _field, edit, body) => {
    const server = fakeServer();
    const user = await open(url);

    await edit(user);

    const sent = await server.write(0);
    expect({ path: sent.path, body: sent.body }).toEqual({
      path: "/api/collection/co-miku",
      body,
    });
    await sent.answer();
  });
});

describe.each([COLLECTION, ORDER, ITEM])("the Edit Item sheet on %s", (url) => {
  const openSheet = async (user: UserEvent) => {
    await press(user, /^Edit (collection )?item$/);
    return within(await screen.findByRole("dialog", { name: "Edit Item" }));
  };

  test("sends what the collector changed, not what the page read again meanwhile", async () => {
    const server = fakeServer();
    const user = await open(url);
    const sheet = await openSheet(user);

    Object.assign(server.item, { shop: "Solaris", collectionDate: "2026-03-01", count: 4 });
    await readAgain();
    await user.clear(sheet.getByLabelText("Price"));
    await user.type(sheet.getByLabelText("Price"), "12.50");
    await user.click(sheet.getByRole("button", { name: "Update" }));

    const sent = await server.write(0);
    expect(sent.body).toEqual({ price: 1250 });
    await sent.answer();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.item).toMatchObject({ shop: "Solaris", count: 4, price: 1250 });
  });

  test("closes without a request when nothing changed, a tag added and removed included", async () => {
    const server = fakeServer();
    const user = await open(url);
    const sheet = await openSheet(user);

    await user.type(sheet.getByRole("combobox", { name: "Tags" }), "Gift{Enter}");
    await user.type(sheet.getByRole("combobox", { name: "Tags" }), "{Backspace}");
    await user.click(sheet.getByRole("button", { name: "Update" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.writes).toEqual([]);
  });
});

test("an Order's Shop and then an item's Count, saved before the page refreshes, both stay", async () => {
  const server = fakeServer();
  const user = await open(ORDER);

  await type(user, "AmiAmi, edit Shop", "Solaris");
  await type(user, "1, edit Count", "2");

  const count = await server.write(1);
  await server.answer(0);
  await count.answer();
  expect(server.item).toMatchObject({ shop: "Solaris", count: 2 });
});

describe("a failed item edit puts back its own field alone", () => {
  const total = () => screen.getByText("Total").parentElement?.textContent;

  test("on an Order's page, a title saved meanwhile stays before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    await type(user, "Alpha, edit Order title", "Beta");
    server.reads.answer = "never";
    await server.answer(1);
    expect(total()).toContain("$12.50");
    await price.answer(500);

    expect(total()).toContain("$10.00");
    expect(screen.getByRole("heading", { name: "Beta" })).toBeTruthy();
  });

  test("on an Order's page, the total keeps a price saved meanwhile before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "1, edit Count", "2");
    const count = await server.write(0);
    await type(user, "$10.00, edit Price", "12.50");
    server.reads.answer = "never";
    await server.answer(1);
    await count.answer(500);

    expect(total()).toContain("$12.50");
  });

  test("in the Collection table, a price saved meanwhile stays when the refetch fails", async () => {
    const server = fakeServer();
    const user = await open(COLLECTION);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    const shop = await server.write(0);
    await type(user, "$10.00, edit Price", "12.50");
    server.reads.answer = "error";
    await server.answer(1);
    await shop.answer(500);

    await shows("AmiAmi, edit Shop");
    await shows("$12.50, edit Price");
  });

  test("in the Collection table, a Shop read since the edit stays when the refetch fails", async () => {
    const server = fakeServer();
    const user = await open(COLLECTION);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    const shop = await server.write(0);
    server.item.shop = "Mandarake";
    await readAgain();
    server.reads.answer = "error";
    await shop.answer(500);

    await shows("Mandarake, edit Shop");
  });

  test("on an Order's page, a price read since the edit stays before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    server.item.price = 1500;
    server.order.total = 1500;
    await readAgain();
    server.reads.answer = "never";
    await price.answer(500);

    expect(total()).toContain("$15.00");
  });
});

test.each([
  ["saved", 200, "$12.50"],
  ["failed", 500, "$10.00"],
] as const)(
  "an item's price edited from the Orders list moves its Order's total at once, and a %s one leaves the right total",
  async (_outcome, status, settled) => {
    const server = fakeServer();
    const user = await open(ORDERS);
    const orderRow = () => screen.getByRole("button", { name: "Collapse row" }).closest("tr");
    expect(orderRow()?.textContent).toContain("$10.00");

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    expect(orderRow()?.textContent).toContain("$12.50");
    server.reads.answer = "never";
    await price.answer(status);

    expect(orderRow()?.textContent).toContain(settled);
  },
);
