import { afterEach, expect } from "bun:test";
import { act, screen, waitFor, within } from "@testing-library/react";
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
import { renderAppRoute, stubFetch } from "./app-route";
import { ORDER_PAGES } from "./arranged-pages";
import { collectionItem } from "./collection-item";
import { answerCollection } from "./collection-list";
import { elapse, elapseDuring, runOnFakeTime } from "./fake-time";
import { order as baseOrder } from "./order";
import { answerOrderItems, answerOrders, readsOrderItems } from "./orders-list";

let queryClient = new QueryClient();
export const currentClient = () => queryClient;

export function startItemEdits() {
  runOnFakeTime();
  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
  });
}

const PAGES = [
  {
    path: "/collection",
    component: CollectionDataGrid,
    validateSearch: collectionSearchSchema,
  },
  ...ORDER_PAGES,
  {
    path: "/item_/$externalId",
    component: ItemRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
] as const;

export const COLLECTION = "/collection";
export const ORDERS = "/orders";
export const ORDER = "/orders_/od-alpha";
export const ITEM = "/item_/1006";

export type Body = Partial<CollectionItem> & {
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

export function fakeServer() {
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
          answer: (status = 200) => {
            if (status === 200) save(path, body);
            resolve(new Response("Answered", { status }));
            return elapse(20);
          },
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

export function newTab() {
  localStorage.setItem("collection:viewMode", JSON.stringify("table"));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
}

export async function open(url: string) {
  newTab();
  const { user } = await openScreen(url);
  return user;
}

export async function everyReadLands() {
  await elapse(20);
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await elapse(20);
}

export async function openScreen(url: string) {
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

export const readAgain = (queryKey: readonly string[] = []) =>
  elapseDuring(20, () => queryClient.invalidateQueries({ queryKey }));

export const press = (user: UserEvent, name: string | RegExp) =>
  user.click(screen.getByRole("button", { name }));

export async function type(user: UserEvent, trigger: string | RegExp, text: string) {
  await press(user, trigger);
  await user.keyboard(`{Control>}a{/Control}${text}{Enter}`);
}

export const shows = (trigger: string) =>
  waitFor(() => expect(screen.getByRole("button", { name: trigger })).toBeTruthy());
