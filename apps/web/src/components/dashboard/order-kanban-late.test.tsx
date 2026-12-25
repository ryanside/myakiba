import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { afterEach, beforeAll, describe, expect, mock, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, fireEvent, waitFor, within } from "@testing-library/react";
import { Result } from "better-result";
import { use } from "react";
import type { ComponentProps } from "react";
import type { DashboardKanbanOrder } from "@/queries/dashboard";
import { countByStatus } from "../../../test/kanban-columns";
import { cardsIn, frame, startDrag, stopDrags, stubKanbanLayout } from "../../../test/kanban-drag";

const writes: unknown[] = [];
const realOrders = await import("@/queries/orders");
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  moveOrderOnBoard: async (orderId: string, move: BoardMove) => {
    writes.push({ orderId, ...move });
    return Result.ok(null);
  },
  fillOrderPaid: async (orderId: string, paid: boolean) => {
    writes.push({ orderId, paid });
    return Result.ok(null);
  },
}));

const FIRST = 4;
let later = Promise.withResolvers<null>();

const realDashboard = await import("@/queries/dashboard");
await mock.module("@/queries/dashboard", () => ({
  ...realDashboard,
  getDashboard: () => new Promise(() => {}),
}));

let leftAt: { readonly scrollX: number; readonly scrollY: number } | undefined;
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useElementScrollRestoration: () => leftAt,
}));

// A picture that waits holds the later cards back, as a slow phone does.
const realThumbnail = await import("@/components/ui/image-thumbnail");
await mock.module("@/components/ui/image-thumbnail", () => ({
  ...realThumbnail,
  ImageThumbnail: ({ title }: ComponentProps<typeof realThumbnail.ImageThumbnail>) => {
    if (Number(title?.split("-")[1]) >= FIRST) use(later.promise);
    return null;
  },
}));

const { default: OrderKanban } = await import("./order-kanban");
const { createQueryClient, useRead } = await import("@/data/client");
const { dashboard } = await import("@/data/resources/dashboard");
const { renderAppRoute } = await import("../../../test/app-route");

setDefaultTimeout(30_000);
beforeAll(() => {
  stubKanbanLayout(() => 100);
  // Outside `act`, a held render waits as in a browser. An event's own `act` would drop it.
  configure({ eventWrapper: (fire) => fire() });
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
});

const ids = (status: OrderStatus, from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => `${status}-${from + index}`);

const cards = (status: OrderStatus, count: number): DashboardKanbanOrder[] =>
  ids(status, 0, count).map((orderId) => ({
    orderId,
    title: orderId,
    status,
    shop: "AmiAmi",
    total: 1000,
    itemImages: [],
    releaseDate: null,
    orderDate: null,
    paymentDate: null,
    shippingDate: null,
    collectionDate: null,
    paid: false,
  }));

const ORDERS = [...cards("Ordered", 7), ...cards("Shipped", 6), ...cards("Owned", 2)];

function Page() {
  const { data } = useRead(dashboard.overview);
  if (!data) return null;
  return (
    <OrderKanban
      orders={data.orders}
      columnTotals={data.columnTotals}
      ordersPages={{ Ordered: {}, Shipped: {}, Owned: {} }}
      isLoading={false}
      currency="JPY"
      dateFormat="MM/DD/YYYY"
    />
  );
}

async function openBoard() {
  const queryClient = createQueryClient();
  const columnTotals = { ...countByStatus(ORDERS), Ordered: 9 };
  queryClient.setQueryData(["dashboard"], { orders: ORDERS, columnTotals });
  await act(async () => {
    await renderAppRoute(
      "/dashboard",
      [{ path: "/dashboard", component: Page, validateSearch: () => ({}) }],
      queryClient,
    );
  });
}

const laterCardsArrive = () =>
  act(async () => {
    later.resolve(null);
    await Bun.sleep(20);
  });

afterEach(async () => {
  await stopDrags();
  cleanup();
  writes.length = 0;
  leftAt = undefined;
  later = Promise.withResolvers();
});

const card = (orderId: string) => {
  const element = document.querySelector<HTMLElement>(
    `[data-slot="kanban-item"][data-value="${orderId}"]`,
  );
  if (!element) throw new Error(`The board shows no ${orderId}`);
  return element;
};
const handleOf = (orderId: string) => {
  const handle = card(orderId).querySelector<HTMLElement>('[data-slot="kanban-item-handle"]');
  if (!handle) throw new Error(`${orderId} has no drag handle`);
  return handle;
};
const board = () => ({
  Ordered: cardsIn("Ordered"),
  Shipped: cardsIn("Shipped"),
  Owned: cardsIn("Owned"),
});
const FIRST_DRAWN = {
  Ordered: ids("Ordered", 0, 4),
  Shipped: ids("Shipped", 0, 4),
  Owned: ids("Owned", 0, 2),
};
const ALL_DRAWN = {
  Ordered: ids("Ordered", 0, 7),
  Shipped: ids("Shipped", 0, 6),
  Owned: ids("Owned", 0, 2),
};

describe("a board with more cards than it draws at first", () => {
  test("shows the first cards of each column and the whole column's count, then the later cards in their places", async () => {
    await openBoard();
    const countOf = () => document.querySelector('[data-slot="badge"]')?.textContent;
    const first = { board: board(), count: countOf() };
    await laterCardsArrive();

    expect({ first, afterwards: { board: board(), count: countOf() } }).toEqual({
      first: { board: FIRST_DRAWN, count: "7 of 9" },
      afterwards: { board: ALL_DRAWN, count: "7 of 9" },
    });
  });

  test("draws every card at once when the collector comes back to a page they left scrolled", async () => {
    leftAt = { scrollX: 0, scrollY: 900 };
    await openBoard();
    const whileDrawing = board();
    await laterCardsArrive();

    expect({ whileDrawing, drawn: board() }).toEqual({
      whileDrawing: { Ordered: [], Shipped: [], Owned: [] },
      drawn: ALL_DRAWN,
    });
  });

  test("takes a Paid click before the later cards arrive, and keeps the focus on it", async () => {
    await openBoard();
    const box = within(card("Ordered-1")).getByRole("checkbox");
    box.focus();
    fireEvent.click(box);
    await frame();
    const early = { drawn: board(), paid: box.getAttribute("aria-checked"), sent: [...writes] };
    await laterCardsArrive();

    expect(early).toEqual({
      drawn: FIRST_DRAWN,
      paid: "true",
      sent: [{ orderId: "Ordered-1", paid: true }],
    });
    expect({ drawn: board(), paid: box.getAttribute("aria-checked") }).toEqual({
      drawn: ALL_DRAWN,
      paid: "true",
    });
    expect(document.activeElement).toBe(box);
  });

  test("drops a card below the last one drawn, in front of the later cards of that column", async () => {
    await openBoard();
    const drop = await startDrag(handleOf("Ordered-0"), { x: 100, y: 10 }, { x: 400, y: 560 });
    const inHand = board();
    await drop();
    const dropped = board();
    await laterCardsArrive();

    const shown = {
      Ordered: ids("Ordered", 1, 4),
      Shipped: [...ids("Shipped", 0, 4), "Ordered-0"],
      Owned: FIRST_DRAWN.Owned,
    };
    expect({ inHand, dropped, sent: writes }).toEqual({
      inHand: shown,
      dropped: shown,
      sent: [
        { orderId: "Ordered-0", status: "Shipped", anchorId: "Shipped-3", placement: "after" },
      ],
    });
    expect(board()).toEqual({
      Ordered: ids("Ordered", 1, 7),
      Shipped: [...ids("Shipped", 0, 4), "Ordered-0", ...ids("Shipped", 4, 6)],
      Owned: ALL_DRAWN.Owned,
    });
  });

  test("a card in hand while the later cards arrive stays in hand and drops beside one of them", async () => {
    await openBoard();
    await startDrag(handleOf("Ordered-0"), { x: 100, y: 10 }, { x: 100, y: 60 });
    await laterCardsArrive();
    const held = document.querySelector<HTMLElement>('[data-slot="kanban"]')?.dataset["dragging"];
    const at = { isPrimary: true, button: 0, pointerId: 1, clientX: 100, clientY: 560 };
    fireEvent.pointerMove(document, at);
    await frame();
    fireEvent.pointerUp(document, at);
    await frame();

    expect({ held, sent: writes, ordered: cardsIn("Ordered") }).toEqual({
      held: "true",
      sent: [{ orderId: "Ordered-0", anchorId: "Ordered-5", placement: "after" }],
      ordered: [...ids("Ordered", 1, 6), "Ordered-0", "Ordered-6"],
    });
  });

  test("a card the keyboard picked up before the later cards arrive moves past the last one drawn once they are there", async () => {
    await openBoard();
    const press = async (target: Element | Document, code: string) => {
      fireEvent.keyDown(target, { code, key: code });
      await act(() => Bun.sleep(60));
    };
    const handle = handleOf("Ordered-3");
    handle.focus();
    await press(handle, "Space");
    await laterCardsArrive();
    await press(document, "ArrowDown");
    await press(document, "Space");

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes).toEqual([{ orderId: "Ordered-3", anchorId: "Ordered-4", placement: "after" }]);
    expect(document.activeElement).toBe(handleOf("Ordered-3"));
  });
});
