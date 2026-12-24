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
  const itemSorts: (string | null)[] = [];

  let isRemoved = false;
  const save = (path: string, body: Body) => {
    if (path === "/api/orders/od-alpha/items/co-miku") {
      isRemoved = true;
      order.total = 0;
      return;
    }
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
    if (request.method === "PUT" || request.method === "DELETE") {
      const body = request.method === "PUT" ? ((await request.json()) as Body) : {};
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
    if (readsOrderItems(url)) {
      if (path.endsWith("/ids")) itemSorts.push(url.searchParams.get("sort"));
      return answerOrderItems(url, isRemoved ? [] : [item]);
    }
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
  return { item, otherItems, order, writes, write, answer, reads, itemSorts };
}

function newTab() {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
}

async function open(url: string) {
  newTab();
  const { user } = await openScreen(url);
  return user;
}

async function everyReadLands() {
  await act(() => Bun.sleep(20));
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await act(() => Bun.sleep(20));
}

async function openScreen(url: string) {
  const { container, goTo } = await renderAppRoute(url, PAGES, queryClient);
  const inScreen = within(container);
  const user = userEvent.setup({ delay: null });
  if (url === ORDERS) await user.click(await inScreen.findByRole("button", { name: "Expand row" }));
  const editItem = () =>
    inScreen.getByRole<HTMLButtonElement>("button", { name: /^Edit (collection )?item$/ });
  await waitFor(() => expect(editItem().disabled).toBe(false));
  return {
    user,
    container,
    goTo: async (next: string) => {
      await act(async () => goTo(next));
      await everyReadLands();
    },
    price: async () => {
      const cell = inScreen.queryByRole("button", { name: /, edit Price$/ });
      const shown = (cell ?? container).textContent?.match(/\$1[05]\.00|\$12\.50/u)?.[0];
      await waitFor(() => expect(editItem().disabled).toBe(false));
      await user.click(editItem());
      const sheet = within(await screen.findByRole("dialog", { name: "Edit Item" }));
      const { value } = sheet.getByLabelText<HTMLInputElement>("Price");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      return { shown: shown ?? value, opensOn: value };
    },
  };
}

const readAgain = (queryKey: readonly string[] = []) =>
  act(async () => {
    await queryClient.invalidateQueries({ queryKey });
    await Bun.sleep(20);
  });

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

  test.each([
    ["saved", 200, "$15.00"],
    ["failed", 500, "$10.00"],
  ])(
    "on an Order's page, a %s price counts in full in a total that never held a price waiting on Collection",
    async (_, status, settled) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const onCollection = await server.write(0);
      cleanup();
      const page = await openScreen(ORDER);
      expect(total()).toContain("$10.00");

      await type(page.user, "$12.50, edit Price", "15.00");
      const onOrder = await server.write(1);
      expect(total()).toContain("$15.00");
      server.reads.answer = "never";
      await onOrder.answer(status);
      await onCollection.answer(500);
      expect(total()).toContain(settled);
    },
  );

  test.each([
    ["saved", 200, "$0.00"],
    ["refused, and every read after it", 500, "$10.00"],
  ])(
    "on an Order's page, a removal takes out only the price its total counted, not one waiting on Collection: both %s",
    async (_, status, settled) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const onCollection = await server.write(0);
      cleanup();
      const page = await openScreen(ORDER);
      expect(total()).toBe("Total$10.00");

      await page.user.click(screen.getByRole("button", { name: "Open menu" }));
      await page.user.click(await screen.findByText("Remove item"));
      const dialog = within(await screen.findByRole("dialog", { name: "Remove item?" }));
      await page.user.click(dialog.getByRole("button", { name: "Remove" }));
      const removal = await server.write(1);
      expect(total()).toBe("Total$0.00");

      server.reads.answer = status === 200 ? "never" : "error";
      await removal.answer(status);
      expect(total()).toBe(`Total${settled}`);
      await onCollection.answer(status);
      await act(() => Bun.sleep(50));
      expect(total()).toBe(`Total${settled}`);
    },
  );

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

describe.each([
  ["saves", 200, "$12.50"],
  ["fails", 500, "$10.00"],
] as const)(
  "a price edit that %s after the old price was read again",
  (_outcome, status, settled) => {
    const both = (price: string) => ({ shown: price, opensOn: price });

    test("shows in the Collection table through a search and after it is cleared", async () => {
      const server = fakeServer();
      await open(COLLECTION);
      cleanup();
      const table = await openScreen(COLLECTION);
      await type(table.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await table.goTo("/collection?search=Miku");
      expect(await table.price()).toEqual(both("$12.50"));
      await table.goTo("/collection?search=Luka");
      expect(screen.queryByText("Hatsune Miku")).toBeNull();
      await table.goTo(COLLECTION);
      expect(await table.price()).toEqual(both("$12.50"));
      await readAgain();
      expect(await table.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await table.price()).toEqual(both(settled));
    });

    test.each([
      ["cards", "grid", "square"],
      ["the gallery", "gallery", "square"],
      ["the masonry gallery", "gallery", "masonry"],
    ])("shows in %s of a search", async (_name, viewMode, galleryLayout) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      localStorage.setItem("collection:viewMode", JSON.stringify(viewMode));
      localStorage.setItem("collection:galleryLayout", JSON.stringify(galleryLayout));
      const tiles = await openScreen("/collection?search=Miku");
      expect(await tiles.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await tiles.price()).toEqual(both(settled));
    });

    test("shows on an Order's page through a new sort, and counts in its total once", async () => {
      const server = fakeServer();
      await open(ORDER);
      cleanup();
      const page = await openScreen(ORDER);
      const total = () => screen.getByText("Total").parentElement?.textContent;
      await type(page.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await press(page.user, "Count");
      await page.user.click(await screen.findByText("Asc"));
      await everyReadLands();
      expect(server.itemSorts).toContain("count");
      expect(await page.price()).toEqual(both("$12.50"));
      expect(total()).toContain("$12.50");
      await readAgain(["orderItems"]);
      expect(await page.price()).toEqual(both("$12.50"));
      expect(total()).toContain("$12.50");

      server.reads.answer = "never";
      await price.answer(status);
      expect(await page.price()).toEqual(both(settled));
      expect(total()).toContain(settled);
    });

    test("shows in the Order's row on the Orders page through a read of its items", async () => {
      const server = fakeServer();
      newTab();
      const list = await openScreen(ORDERS);
      await type(list.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await readAgain(["orderItems"]);
      expect(await list.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await list.price()).toEqual(both(settled));
    });

    test("shows on the Item's page, opened while it saves", async () => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      const itemPage = await openScreen(ITEM);
      expect(await itemPage.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await itemPage.price()).toEqual(both(settled));
    });
  },
);

test("of two prices saving at once, the newer shows until both have answered, whichever answers first", async () => {
  const server = fakeServer();
  newTab();
  const table = await openScreen(COLLECTION);
  await type(table.user, "$10.00, edit Price", "12.50");
  await type(table.user, "$12.50, edit Price", "15.00");
  const older = await server.write(0);
  const newer = await server.write(1);

  await newer.answer();
  expect(await table.price()).toEqual({ shown: "$15.00", opensOn: "$15.00" });
  server.reads.answer = "never";
  await older.answer();
  expect(await table.price()).toEqual({ shown: "$15.00", opensOn: "$15.00" });
});
