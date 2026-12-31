import { afterEach, beforeEach } from "bun:test";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { renderAppRoute, stubFetch } from "./app-route";
import { ARRANGED_PAGES } from "./arranged-pages";
import { collectionItem } from "./collection-item";
import { answerCollection } from "./collection-list";
import { pass } from "./kanban-drag";
import { order as baseOrder } from "./order";
import { answerOrderItems, answerOrders, readsOrderItems } from "./orders-list";

let queryClient = new QueryClient();
export const currentClient = () => queryClient;

export function startManualOrder() {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
  });
}

export type Page = {
  readonly name: string;
  readonly url: string;
  readonly move: string;
  readonly rows: string;
};
export const ORDERS: Page = {
  name: "the Orders page",
  url: "/orders",
  move: "/api/orders/order",
  rows: "Orders",
};
export const COLLECTION: Page = {
  name: "the Collection page",
  url: "/collection",
  move: "/api/collection/order",
  rows: "items",
};
export const ORDER_PAGE: Page = {
  name: "an Order's own page",
  url: "/orders_/od-1",
  move: "/api/orders/od-1/items/order",
  rows: "items",
};
export const EVERY_PAGE = [ORDERS, COLLECTION, ORDER_PAGE].map(
  (page) => [page.name, page] as const,
);

export const TITLES = ["Alpha", "Beta", "Gamma"];

function moved<Row>(rows: readonly Row[], idOf: (row: Row) => string, move: PositionOrderInput) {
  const isMoving = (row: Row) => move.movedIds.includes(idOf(row));
  const ends = [rows.filter(isMoving), rows.filter((row) => !isMoving(row))];
  return (move.placement === "before" ? ends : ends.toReversed()).flat();
}

const ITEM_PATH = /^\/api\/collection\/co-\d+$/u;

function fakeServer(orderCount: number) {
  let orders = Array.from({ length: orderCount }, (_, index) => ({
    ...baseOrder,
    orderId: `od-${index + 1}`,
    title: TITLES[index] ?? `Order ${index + 1}`,
  }));
  let items = TITLES.map((itemTitle, index) =>
    collectionItem({ id: `co-${index + 1}`, itemTitle }),
  );
  const moves: {
    readonly path: string;
    readonly move: PositionOrderInput;
    readonly answer: (status?: number) => Promise<void>;
  }[] = [];
  const reads: string[] = [];
  let listsAnswer: Promise<unknown> = Promise.resolve();
  const answerRead = (url: URL): Response => {
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.endsWith("/item-releases")) return Response.json([]);
    if (url.pathname.startsWith("/api/collection")) return answerCollection(url, items);
    if (readsOrderItems(url)) return answerOrderItems(url, items);
    const images = items.map(({ id }) => `https://example.com/${id}.jpg`);
    if (url.pathname === "/api/orders/od-1")
      return Response.json({
        ...baseOrder,
        orderId: "od-1",
        title: "An Order",
        itemCount: 3,
        images,
      });
    return answerOrders(
      url,
      orders.map((order) => (order.orderId === "od-1" ? { ...order, images } : order)),
    );
  };

  stubFetch(async (request) => {
    const url = new URL(request.url);
    if (request.method === "PUT") {
      const move = (await request.json()) as PositionOrderInput;
      return new Promise<Response>((resolve) => {
        moves.push({
          path: url.pathname,
          move,
          answer: (status = 200) => {
            if (status === 200 && url.pathname === ORDERS.move)
              orders = moved(orders, ({ orderId }) => orderId, move);
            else if (status === 200 && ITEM_PATH.test(url.pathname))
              items = items.map((item) =>
                url.pathname.endsWith(`/${item.id}`) ? { ...item, ...move } : item,
              );
            else if (status === 200) items = moved(items, ({ id }) => id, move);
            resolve(new Response("The server refused the move", { status }));
            return pass(20);
          },
        });
      });
    }
    reads.push(`${url.pathname}${url.search}`);
    const answer = answerRead(url);
    if (/\/(?:ids|items)$/u.test(url.pathname)) await listsAnswer;
    return answer;
  });
  const holdLists = () => {
    const { promise, resolve } = Promise.withResolvers();
    listsAnswer = promise;
    return () => resolve();
  };
  const moveElsewhere = (move: PositionOrderInput) => {
    orders = moved(orders, ({ orderId }) => orderId, move);
    items = moved(items, ({ id }) => id, move);
  };
  return { moves, reads, holdLists, moveElsewhere };
}

export async function open(url: string, orderCount = TITLES.length) {
  const user = userEvent.setup({ delay: null });
  const server = fakeServer(orderCount);
  const { currentUrl, goTo } = await renderAppRoute(url, ARRANGED_PAGES, queryClient);
  await screen.findByText("Beta");
  const shown = () =>
    [...document.querySelectorAll("tbody tr[data-row]")].map((row) =>
      TITLES.find((title) => row.textContent?.includes(title)),
    );
  return {
    server,
    user,
    currentUrl,
    goTo,
    shown,
    handles: () =>
      screen
        .queryAllByRole("button", { name: /^Reorder / })
        .map((handle) => handle.getAttribute("aria-label")),
    openRowMenu: async (title: string) => {
      const row = screen.getByText(title).closest("tr");
      if (!row) throw new Error(`No row holds ${title}`);
      await user.click(within(row).getByRole("button", { name: "Open menu" }));
    },
    openSort: async () => {
      await user.click(screen.getByRole("combobox", { name: /^Sorted by/ }));
      return screen.findByPlaceholderText("Search columns...");
    },
  };
}

export const EVERY_HANDLE = ["Reorder Alpha", "Reorder Beta", "Reorder Gamma"];
