import { afterEach, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import type { RouteComponent } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import { toast } from "@/components/ui/toast";
import { Route as ItemRoute } from "@/routes/(app)/item_.$externalId";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { order as baseOrder, ordersPage } from "../../test/order";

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

const RELEASE = {
  id: "release-june",
  date: { start: "2026-06-01", precision: "month" },
  type: "Standard",
  price: null,
  priceCurrency: null,
  barcode: null,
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
  const otherItems: CollectionItem[] = [];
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
    const path = new URL(request.url).pathname;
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
    if (path === "/api/orders") return Response.json({ ...ordersPage, items: [order] });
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
          releases: [RELEASE],
          entries: [],
        },
      });
    }
    if (path === `/api/item/${item.itemId}/releases`) return Response.json({ releases: [RELEASE] });
    if (path === "/api/item/1006/orders") return Response.json({ orders: [] });
    if (path === "/api/item/1006/collection")
      return Response.json({ collection: [item, ...otherItems] });
    const totals = { totalCount: 1, totalValue: 1000, paidItemCount: 1, totalItemsThisMonth: 0 };
    return Response.json({ items: [item], ...totals });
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
  return { item, otherItems, order, writes, write, answer, reads };
}

async function open(url: string) {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

async function choose(user: UserEvent, field: string, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function pickDay(user: UserEvent, trigger: string, day: RegExp) {
  await press(user, trigger);
  await press(user, day);
}
const TODAY = /^Today, /;
const today = () => format(new Date(), "yyyy-MM-dd");

type InPlaceEdit = readonly [
  field: string,
  edit: (user: UserEvent) => Promise<void>,
  body: () => Partial<CollectionItem>,
];

const ITEM_PAGE_EDITS: readonly InPlaceEdit[] = [
  ["Count", (user) => type(user, "1, edit Count", "2"), () => ({ count: 2 })],
  ["Price", (user) => type(user, "$10.00, edit Price", "12.50"), () => ({ price: 1250 })],
  [
    "Condition",
    (user) => choose(user, "Condition", "Pre-Owned"),
    () => ({ condition: "Pre-Owned" }),
  ],
  ["Shop", (user) => type(user, "AmiAmi, edit Shop", "Solaris"), () => ({ shop: "Solaris" })],
  [
    "Shipping Method",
    (user) => choose(user, "Shipping method", "EMS"),
    () => ({ shippingMethod: "EMS" }),
  ],
  ["Release", (user) => choose(user, "Release", /Jun 2026/), () => ({ releaseId: "release-june" })],
  ["status", (user) => choose(user, "Status", "Shipped"), () => ({ status: "Shipped" })],
  [
    "Order Date",
    (user) => pickDay(user, "01/05/2026, edit Order Date", /January 20th, 2026/),
    () => ({ orderDate: "2026-01-20" }),
  ],
  [
    "Shipping Date",
    (user) => pickDay(user, "Add date, edit Shipping Date", TODAY),
    () => ({ shippingDate: today() }),
  ],
  [
    "Collection Date",
    (user) => pickDay(user, "Add date, edit Collection Date", TODAY),
    () => ({ collectionDate: today() }),
  ],
  [
    "Payment Date",
    (user) => pickDay(user, "Add, edit Payment Date", TODAY),
    () => ({ paymentDate: today() }),
  ],
  [
    "Score",
    async (user) => {
      await press(user, "Add, edit Score");
      await press(user, "8 stars");
    },
    () => ({ score: "8.0" }),
  ],
  [
    "Tags",
    async (user) => {
      await press(user, "Edit Tags");
      await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}");
      await press(user, "Remove tag Vocaloid");
      await press(user, "Done");
    },
    () => ({ tags: ["Gift"] }),
  ],
  [
    "Notes",
    async (user) => {
      await press(user, "Add notes, edit Notes");
      await user.keyboard("Box dented{Enter}Refund asked{Control>}{Enter}{/Control}");
    },
    () => ({ notes: "Box dented\nRefund asked" }),
  ],
];

describe("on the Item page", () => {
  test.each(ITEM_PAGE_EDITS)(
    "a %s edit in place writes that field alone, once",
    async (_field, edit, body) => {
      const server = fakeServer();
      const user = await open(ITEM);

      await edit(user);

      const sent = await server.write(0);
      await sent.answer();
      expect(server.writes.map((write) => write.body)).toEqual([body()]);
    },
  );

  test("edits of two fields right after each other both show and both stay", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    await type(user, "1, edit Count", "2");
    await server.answer(0);
    await shows("Solaris, edit Shop");
    await shows("2, edit Count");

    await server.answer(1);
    await shows("Solaris, edit Shop");
    await shows("2, edit Count");
    expect(server.item).toMatchObject({ shop: "Solaris", count: 2 });
  });

  test("a status change shows the date the server set", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await choose(user, "Status", "Shipped");
    const sent = await server.write(0);
    server.item.shippingDate = "2026-03-10";
    await sent.answer();

    await shows("03/10/2026, edit Shipping Date");
  });

  test("each of an Item's Collection Items is a group named by its place among them", async () => {
    const server = fakeServer();
    await open(ITEM);
    expect(screen.getByRole("group", { name: "Collection item 1 of 1" })).toBeTruthy();

    server.otherItems.push(collectionItem({ id: "co-miku-2", itemExternalId: 1006, count: 3 }));
    await readAgain();

    const second = await screen.findByRole("group", { name: "Collection item 2 of 2" });
    expect(within(second).getByRole("button", { name: "3, edit Count" })).toBeTruthy();
    const first = screen.getByRole("group", { name: "Collection item 1 of 2" });
    expect(within(first).getByRole("button", { name: "1, edit Count" })).toBeTruthy();
  });

  test("tags the server refuses go back to the saved ones", async () => {
    const server = fakeServer();
    const user = await open(ITEM);
    const tags = () => screen.getAllByRole("link", { name: /^(Vocaloid|Gift)$/ }).map(textOf);

    await press(user, "Edit Tags");
    await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}");
    await press(user, "Done");
    await waitFor(() => expect(tags()).toEqual(["Vocaloid", "Gift"]));
    // The page puts them back itself, even when it cannot read the item again.
    server.reads.answer = "error";
    await server.answer(0, 409);

    await waitFor(() => expect(tags()).toEqual(["Vocaloid"]));
    await press(user, "Edit Tags");
    expect(await screen.findByRole("button", { name: "Remove tag Gift" })).toBeTruthy();
  });

  test("an open tag editor keeps its draft through a refetch", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await press(user, "Edit Tags");
    await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}Fr");
    server.item.tags = ["Vocaloid", "Preorder"];
    await act(async () => {
      await queryClient.invalidateQueries();
    });

    await waitFor(() => expect(screen.getByText("Preorder")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Remove tag Gift" })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("combobox", { name: "Tags" }).value).toBe("Fr");
  });
});

const textOf = (element: HTMLElement) => element.textContent;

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

test("a refetch that fails keeps the Item page and the open sheet's draft on screen", async () => {
  const server = fakeServer();
  const user = await open(ITEM);
  await press(user, "Edit collection item");
  const sheet = within(await screen.findByRole("dialog", { name: "Edit Item" }));
  await user.clear(sheet.getByLabelText("Price"));
  await user.type(sheet.getByLabelText("Price"), "12.50");

  server.reads.answer = "error";
  await act(async () => {
    await queryClient.invalidateQueries();
  });
  await act(() => Bun.sleep(10));

  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Price" }).value).toBe("$12.50");
  expect(screen.getByRole("heading", { name: "Hatsune Miku", hidden: true })).toBeTruthy();
});

test("an item edit the server refuses says why", async () => {
  const shown = spyOn(toast, "add");
  const server = fakeServer();
  const user = await open(COLLECTION);

  await type(user, "AmiAmi, edit Shop", "Solaris");
  await server.answer(0, 409);

  const titles = shown.mock.calls.map(([{ title }]) => title);
  shown.mockRestore();
  expect(titles).toEqual(["Answered"]);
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
