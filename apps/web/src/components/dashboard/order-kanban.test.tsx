import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { afterEach, beforeAll, beforeEach, describe, expect, jest, mock, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import type { DashboardKanbanOrder } from "@/queries/dashboard";
import { elapse, stopFakeTime } from "../../../test/fake-time";
import {
  cardsIn,
  drag,
  frame,
  handleOf,
  startDrag,
  stopDrags,
  stubKanbanLayout,
  untilClicksLandAfterDrop,
} from "../../../test/kanban-drag";
import { countByStatus, order, uncutColumns } from "../../../test/kanban-columns";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { Result } from "better-result";

type Write = {
  readonly orderId: string;
  readonly change: Readonly<Record<string, string | boolean | null | ReleaseDate>>;
  readonly settle: () => void;
  readonly fail: () => void;
};
const writes: Write[] = [];
let server: readonly DashboardKanbanOrder[] = [];
let queryClient = new QueryClient();
let heldFetches: Promise<unknown> = Promise.resolve();
let fetchesHeld = false;

async function idle() {
  await waitFor(() => expect(queryClient.isFetching({ queryKey: ["dashboard"] })).toBe(0), {
    timeout: 10_000,
  });
  await frame();
}

const holdFetches = () => {
  const { promise, resolve } = Promise.withResolvers<null>();
  heldFetches = promise;
  fetchesHeld = true;
  return async () => {
    fetchesHeld = false;
    resolve(null);
    await idle();
  };
};

const sendWrite = (orderId: string, change: Write["change"]) =>
  new Promise((resolve) => {
    writes.push({
      orderId,
      change,
      settle: () => resolve(Result.ok(null)),
      fail: () =>
        resolve(
          Result.err(new ApiServerError({ status: 500, body: "offline", message: "offline" })),
        ),
    });
  });

const realOrders = await import("@/queries/orders");
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  updateOrderStatus: (orderId: string, status: string) => sendWrite(orderId, { status }),
  moveOrderOnBoard: (orderId: string, move: BoardMove) => sendWrite(orderId, move),
  updateOrderDate: (
    orderId: string,
    change: { field: string; date: string | ReleaseDate | null },
  ) => sendWrite(orderId, { [change.field]: change.date }),
  fillOrderPaid: (orderId: string, paid: boolean) => sendWrite(orderId, { paid }),
}));
const realDashboard = await import("@/queries/dashboard");
await mock.module("@/queries/dashboard", () => ({
  ...realDashboard,
  getReleaseCalendar: () => new Promise(() => {}),
}));
const drawnLinks: ReactNode[] = [];
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  Link: ({ children, "aria-hidden": hidden }: ComponentProps<"a">) => {
    if (!hidden) drawnLinks.push(children);
    return (
      <a href="#order" aria-hidden={hidden}>
        {children}
      </a>
    );
  },
}));

const { default: OrderKanban } = await import("./order-kanban");
const { MonthlyTab } = await import("./monthly-tab");

beforeAll(() => stubKanbanLayout(() => 100));

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(async () => {
  await stopDrags();
  stopFakeTime();
  writes.length = 0;
  server = [];
  heldFetches = Promise.resolve();
  fetchesHeld = false;
});

type Formats = Pick<ComponentProps<typeof OrderKanban>, "currency" | "dateFormat">;
const US_FORMATS: Formats = { currency: "USD", dateFormat: "MM/DD/YYYY" };

function Dashboard({ formats = US_FORMATS }: { readonly formats?: Formats }) {
  const { data, isPending } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      await heldFetches;
      const orders = structuredClone(server);
      return { orders, columnTotals: countByStatus(orders) };
    },
  });
  return (
    <OrderKanban
      {...uncutColumns([])}
      {...(data ?? { orders: [] })}
      isLoading={isPending}
      {...formats}
    />
  );
}

function MonthlyDashboard({ month }: { readonly month: number }) {
  const { data, isPending } = useQuery({
    queryKey: ["dashboard", "monthly", month, 2026],
    queryFn: async () => {
      await heldFetches;
      const orders = structuredClone(
        server.filter((candidate) =>
          candidate.releaseDate?.start.startsWith(`2026-${String(month).padStart(2, "0")}`),
        ),
      );
      return {
        itemCount: 0,
        orderCount: 0,
        unpaidOrderCount: 0,
        paidAmount: 0,
        unpaidAmount: 0,
        shopBreakdown: [],
        costBreakdown: { items: 0, shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
        orders,
        columnTotals: countByStatus(orders),
      };
    },
  });
  return (
    <MonthlyTab
      data={data}
      isLoading={isPending}
      isError={false}
      error={null}
      currency="USD"
      locale="en-US"
      dateFormat="MM/DD/YYYY"
      month={month}
      year={2026}
    />
  );
}

async function renderBoard(orders: readonly DashboardKanbanOrder[], month?: number) {
  server = orders;
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  const ui = (shownMonth?: number, formats?: Formats) => (
    <QueryClientProvider client={queryClient}>
      {shownMonth === undefined ? (
        <Dashboard formats={formats} />
      ) : (
        <MonthlyDashboard month={shownMonth} />
      )}
    </QueryClientProvider>
  );
  const view = render(ui(month));
  await idle();
  return {
    showMonth: async (nextMonth: number) => {
      view.rerender(ui(nextMonth));
      await idle();
    },
    showIn: (formats: Formats) => view.rerender(ui(month, formats)),
    refetchLands: async (next: readonly DashboardKanbanOrder[]) => {
      server = next;
      await act(() => queryClient.refetchQueries({ queryKey: ["dashboard"] }));
      await frame();
    },
  };
}

const card = (orderId: string) => {
  const element = document.querySelector<HTMLElement>(
    `[data-slot="kanban-item"][data-value="${orderId}"]`,
  );
  if (!element) throw new Error(`no card for ${orderId}`);
  return element;
};

const board = () => ({
  Ordered: cardsIn("Ordered"),
  Shipped: cardsIn("Shipped"),
  Owned: cardsIn("Owned"),
});

function watchColumnsOf(orderId: string) {
  const columns = new Set<string>();
  const record = (records: MutationRecord[]) => {
    for (const { target, addedNodes } of records) {
      for (const node of addedNodes) {
        if (node instanceof HTMLElement && node.dataset.value === orderId) {
          const column = (target as HTMLElement).closest<HTMLElement>(
            '[data-slot="kanban-column"]',
          );
          if (column?.dataset.value) columns.add(column.dataset.value);
        }
      }
    }
  };
  const observer = new MutationObserver(record);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    record(observer.takeRecords());
    observer.disconnect();
    return [...columns];
  };
}

function afterServerWrite(
  candidate: DashboardKanbanOrder,
  change: Write["change"],
): DashboardKanbanOrder {
  return { ...candidate, ...change } as DashboardKanbanOrder;
}

const paidBox = (orderId: string) =>
  within(card(orderId)).getByRole("checkbox", { name: `${orderId} preorder paid` });
const shownPaid = (orderId: string) => paidBox(orderId).getAttribute("aria-checked");

async function clickPaid(orderId: string) {
  await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).click(paidBox(orderId));
}

const sentWrites = () => writes.map(({ orderId, change }) => ({ orderId, change }));

const shownTitle = (orderId: string) => within(card(orderId)).getByRole("link").textContent;

const dateButton = (orderId: string, label: string) =>
  within(card(orderId)).getByRole("button", { name: new RegExp(`^${label}`, "u") });

const shownDate = (orderId: string, label: string) =>
  dateButton(orderId, label).lastElementChild?.textContent;

async function settle(write: Write | undefined, outcome: "settle" | "fail" = "settle") {
  if (!write) throw new Error("no write in flight");
  if (outcome === "settle") {
    server = server.map((candidate) =>
      candidate.orderId === write.orderId ? afterServerWrite(candidate, write.change) : candidate,
    );
  }
  await act(async () => write[outcome]());
  await (fetchesHeld ? frame() : idle());
}

const focusedCard = () => {
  const focused = document.activeElement;
  const id = focused?.closest<HTMLElement>('[data-slot="kanban-item"]')?.dataset.value;
  const column = focused?.closest<HTMLElement>('[data-slot="kanban-column"]')?.dataset.value;
  return id ? `${id} in ${column}` : "nothing";
};

async function asInBrowser(step: () => void) {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
  try {
    step();
    for (let passed = 0; passed < 100; passed += 10) {
      jest.advanceTimersByTime(10);
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    }
  } finally {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  }
}

const pressKey = (target: Node, code: string) =>
  asInBrowser(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { code, key: code, bubbles: true }));
  });

async function holdOverNextColumn(orderId: string) {
  const handle = handleOf(orderId);
  if (handle instanceof HTMLElement) handle.focus();
  await pressKey(handle, "Space");
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("was moved over"));
  await pressKey(document, "ArrowRight");
  await waitFor(() => expect(cardsIn("Ordered")).not.toContain(orderId));
}

async function settleAsInBrowser(write: Write | undefined) {
  if (!write) throw new Error("no write in flight");
  server = server.map((candidate) =>
    candidate.orderId === write.orderId ? afterServerWrite(candidate, write.change) : candidate,
  );
  await asInBrowser(write.settle);
  await idle();
}

async function pickDate(orderId: string, label: string, dayLabel: RegExp) {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await user.click(dateButton(orderId, label));
  await user.click(screen.getByRole("button", { name: dayLabel }));
  await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
}

const pickPaymentDate = (orderId: string, dayLabel: RegExp) =>
  pickDate(orderId, "Payment", dayLabel);

describe("a dashboard kanban card keeps the user's change while its write is in flight", () => {
  test("a moved card stays in its new column when a refetch lands mid-write, then follows the server", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    expect(sentWrites()).toEqual([
      { orderId: "miku", change: { status: "Shipped", anchorId: "rin", placement: "after" } },
    ]);

    await refetchLands([order("miku", "Ordered"), order("rin", "Owned")]);
    const midWrite = board();
    await settle(writes[0]);
    const afterWrite = board();
    await refetchLands([order("miku", "Owned"), order("rin", "Owned")]);
    const afterServerMove = board();

    expect({ midWrite, afterWrite, afterServerMove }).toEqual({
      midWrite: { Ordered: [], Shipped: ["miku"], Owned: ["rin"] },
      afterWrite: { Ordered: [], Shipped: ["miku"], Owned: ["rin"] },
      afterServerMove: { Ordered: [], Shipped: [], Owned: ["miku", "rin"] },
    });
  });

  test("a moved card keeps its slot when the refetch also brings a new card into its column", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 20 });
    const dropped = board();
    await refetchLands([
      order("miku", "Ordered"),
      order("rin", "Shipped"),
      order("len", "Shipped"),
    ]);

    expect({ dropped, midWrite: board() }).toEqual({
      dropped: { Ordered: [], Shipped: ["miku", "rin"], Owned: [] },
      midWrite: { Ordered: [], Shipped: ["miku", "rin", "len"], Owned: [] },
    });
  });

  test("a moved card stays below the card it was dropped under when the refetch brings a new card above both", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    const dropped = board();
    await refetchLands([
      order("miku", "Ordered"),
      order("len", "Shipped"),
      order("rin", "Shipped"),
    ]);

    expect({ dropped, midWrite: board() }).toEqual({
      dropped: { Ordered: [], Shipped: ["rin", "miku"], Owned: [] },
      midWrite: { Ordered: [], Shipped: ["len", "rin", "miku"], Owned: [] },
    });
  });

  test("a card whose moves all fail returns to its first slot, then the board follows the server", async () => {
    const { refetchLands } = await renderBoard([
      order("miku", "Ordered"),
      order("luka", "Ordered"),
      order("rin", "Shipped"),
    ]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    await refetchLands([
      order("miku", "Ordered"),
      order("luka", "Ordered"),
      order("rin", "Shipped"),
      order("len", "Owned"),
    ]);
    await drag(handleOf("miku"), { x: 400, y: 110 }, { x: 100, y: 150 });
    server = [...server, order("kaito", "Owned")];
    const releaseFetches = holdFetches();
    await settle(writes[0], "fail");
    await settle(writes[1], "fail");
    const afterFailures = board();
    await releaseFetches();

    expect({ sent: sentWrites(), afterFailures, afterRefetch: board() }).toEqual({
      sent: [
        { orderId: "miku", change: { status: "Shipped", anchorId: "rin", placement: "after" } },
        { orderId: "miku", change: { status: "Ordered", anchorId: "luka", placement: "after" } },
      ],
      afterFailures: { Ordered: ["miku", "luka"], Shipped: ["rin"], Owned: ["len"] },
      afterRefetch: {
        Ordered: ["miku", "luka"],
        Shipped: ["rin"],
        Owned: ["len", "kaito"],
      },
    });
  });

  test("a card the server moved again during its status write shows in the server's column once the write settles", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    const movedByAnotherClient = [order("miku", "Owned"), order("rin", "Shipped")];
    await refetchLands(movedByAnotherClient);
    const midWrite = board();
    const releaseFetches = holdFetches();
    await settle(writes[0]);
    server = movedByAnotherClient;
    await releaseFetches();

    expect({ midWrite, afterWrite: board() }).toEqual({
      midWrite: { Ordered: [], Shipped: ["rin", "miku"], Owned: [] },
      afterWrite: { Ordered: [], Shipped: ["rin"], Owned: ["miku"] },
    });
  });

  test("a card held over another column never jumps back to its old column when an equal refetch lands, and its drop sends the write", async () => {
    const orders = [order("miku", "Ordered"), order("rin", "Shipped")];
    const { refetchLands } = await renderBoard(orders);

    const drop = await startDrag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    const stopWatching = watchColumnsOf("miku");
    await refetchLands(orders);
    const shownInWhileHeld = stopWatching();
    await drop();

    expect({ shownInWhileHeld, sent: sentWrites(), dropped: board() }).toEqual({
      shownInWhileHeld: [],
      sent: [
        { orderId: "miku", change: { status: "Shipped", anchorId: "rin", placement: "after" } },
      ],
      dropped: { Ordered: [], Shipped: ["rin", "miku"], Owned: [] },
    });
  });

  test("a read that lands while a card is in hand moves no card under it until it is let go", async () => {
    const orders = [order("miku", "Ordered"), order("rin", "Shipped")];
    const { refetchLands } = await renderBoard(orders);

    const drop = await startDrag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    const inHand = board();
    await refetchLands([order("luka", "Ordered"), order("len", "Shipped"), ...orders]);
    const afterRead = board();
    await drop();

    expect({ inHand, afterRead, dropped: board() }).toEqual({
      inHand: { Ordered: [], Shipped: ["rin", "miku"], Owned: [] },
      afterRead: { Ordered: [], Shipped: ["rin", "miku"], Owned: [] },
      dropped: { Ordered: ["luka"], Shipped: ["len", "rin", "miku"], Owned: [] },
    });
  });

  test("a card dropped back in its own column shows a server change made while it was held", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    const drop = await startDrag(handleOf("miku"), { x: 100, y: 10 }, { x: 100, y: 70 });
    await refetchLands([
      order("miku", "Ordered", { title: "miku deluxe preorder" }),
      order("rin", "Shipped"),
    ]);
    await drop();

    expect({ sent: sentWrites(), title: shownTitle("miku") }).toEqual({
      sent: [],
      title: "miku deluxe preorder",
    });
  });

  test("a drag cancelled with Escape shows a server change made while the card was held", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await startDrag(handleOf("miku"), { x: 100, y: 10 }, { x: 100, y: 70 });
    await refetchLands([
      order("miku", "Ordered", { title: "miku deluxe preorder" }),
      order("rin", "Shipped"),
    ]);
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await frame();

    expect({ sent: sentWrites(), title: shownTitle("miku") }).toEqual({
      sent: [],
      title: "miku deluxe preorder",
    });
  });

  test("a card flicked and released in one instant still shows server changes afterwards", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);
    const pointer = { isPrimary: true, button: 0, pointerId: 1, bubbles: true };

    const handle = handleOf("miku");
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      handle.dispatchEvent(
        new PointerEvent("pointerdown", { ...pointer, clientX: 100, clientY: 10 }),
      );
      document.dispatchEvent(
        new PointerEvent("pointermove", { ...pointer, clientX: 400, clientY: 150 }),
      );
      document.dispatchEvent(
        new PointerEvent("pointerup", { ...pointer, clientX: 400, clientY: 150 }),
      );
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }
    await frame();
    await refetchLands([
      order("miku", "Ordered", { title: "miku deluxe preorder" }),
      order("rin", "Shipped"),
    ]);

    expect(shownTitle("miku")).toBe("miku deluxe preorder");
  });

  test("a card the keyboard dropped in another column keeps the focus while it saves and once it saved", async () => {
    await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await holdOverNextColumn("miku");
    await pressKey(document, "Space");
    const whileSaving = focusedCard();
    const stopWatching = watchColumnsOf("miku");
    await settleAsInBrowser(writes[0]);

    expect({ whileSaving, movedAgain: stopWatching(), saved: focusedCard() }).toEqual({
      whileSaving: "miku in Shipped",
      movedAgain: [],
      saved: "miku in Shipped",
    });
  });

  test("a card held over another column keeps the focus when Escape sends it back", async () => {
    await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await holdOverNextColumn("miku");
    const inHand = board();
    await pressKey(document, "Escape");

    expect({ inHand, focus: focusedCard(), sent: sentWrites() }).toEqual({
      inHand: { Ordered: [], Shipped: ["miku", "rin"], Owned: [] },
      focus: "miku in Ordered",
      sent: [],
    });
  });

  test("a card moved to Owned leaves the board when a mid-write refetch no longer lists it and stays gone after its write settles", async () => {
    const { refetchLands } = await renderBoard([order("miku", "Ordered"), order("rin", "Shipped")]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 700, y: 150 });
    expect(sentWrites()).toEqual([{ orderId: "miku", change: { status: "Owned" } }]);

    await refetchLands([order("rin", "Shipped")]);
    const midWrite = board();
    await settle(writes[0]);

    expect({ midWrite, afterWrite: board() }).toEqual({
      midWrite: { Ordered: [], Shipped: ["rin"], Owned: [] },
      afterWrite: { Ordered: [], Shipped: ["rin"], Owned: [] },
    });
  });

  test("an edited date stays on the card when a refetch lands mid-write", async () => {
    const { refetchLands } = await renderBoard([
      order("miku", "Shipped", { paymentDate: "2026-03-10" }),
      order("rin", "Shipped"),
    ]);

    await pickPaymentDate("miku", /March 20th, 2026/);
    expect(sentWrites()).toEqual([{ orderId: "miku", change: { paymentDate: "2026-03-20" } }]);

    await refetchLands([
      order("miku", "Shipped", { paymentDate: "2026-03-10" }),
      order("rin", "Owned"),
    ]);
    const midWrite = shownDate("miku", "Payment");
    await settle(writes[0]);

    expect({ midWrite, afterWrite: shownDate("miku", "Payment") }).toEqual({
      midWrite: "03/20/2026",
      afterWrite: "03/20/2026",
    });
  });

  test("a card the server moved during its date write shows in the server's column with its new date", async () => {
    const { refetchLands } = await renderBoard([
      order("miku", "Shipped", { paymentDate: "2026-03-10" }),
      order("rin", "Shipped"),
    ]);

    await pickPaymentDate("miku", /March 20th, 2026/);
    await refetchLands([
      order("miku", "Owned", { paymentDate: "2026-03-20" }),
      order("rin", "Shipped"),
    ]);
    const midWrite = board();
    await settle(writes[0]);

    expect({ midWrite, afterWrite: board(), shownDate: shownDate("miku", "Payment") }).toEqual({
      midWrite: { Ordered: [], Shipped: ["rin"], Owned: ["miku"] },
      afterWrite: { Ordered: [], Shipped: ["rin"], Owned: ["miku"] },
      shownDate: "03/20/2026",
    });
  });

  test("a card moved on one month's board does not show on the next month's board while its write is in flight", async () => {
    const { showMonth } = await renderBoard(
      [
        order("miku", "Ordered", { releaseDate: { start: "2026-03-05", precision: "day" } }),
        order("rin", "Shipped", { releaseDate: { start: "2026-03-07", precision: "day" } }),
        order("len", "Shipped", { releaseDate: { start: "2026-04-02", precision: "day" } }),
      ],
      3,
    );
    const march = board();

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    await showMonth(4);

    expect({ march, aprilMidWrite: board() }).toEqual({
      march: { Ordered: ["miku"], Shipped: ["rin"], Owned: [] },
      aprilMidWrite: { Ordered: [], Shipped: ["len"], Owned: [] },
    });
  });

  test("a card moved again after a month round trip ends in the column it was moved to last", async () => {
    const { showMonth } = await renderBoard(
      [
        order("miku", "Ordered", { releaseDate: { start: "2026-03-05", precision: "day" } }),
        order("rin", "Shipped", { releaseDate: { start: "2026-04-02", precision: "day" } }),
      ],
      3,
    );

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    await showMonth(4);
    await showMonth(3);
    const backInMarch = board();
    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 700, y: 150 });
    const inFlight = sentWrites();
    await settle(writes[0]);
    await settle(writes[1]);

    expect({ backInMarch, inFlight, sent: sentWrites(), afterWrites: board() }).toEqual({
      backInMarch: { Ordered: [], Shipped: ["miku"], Owned: [] },
      inFlight: [{ orderId: "miku", change: { status: "Shipped" } }],
      sent: [
        { orderId: "miku", change: { status: "Shipped" } },
        { orderId: "miku", change: { status: "Owned" } },
      ],
      afterWrites: { Ordered: [], Shipped: [], Owned: ["miku"] },
    });
  });
});

describe("a card's changes save in the order they were made", () => {
  const dated = order("miku", "Ordered", {
    paymentDate: "2026-03-10",
    shippingDate: "2026-03-12",
  });
  const setPaymentDate = () => pickPaymentDate("miku", /March 20th, 2026/);
  const clearShippingDate = () => pickDate("miku", "Shipped", /March 12th, 2026/);
  const dropOnShipped = async () => {
    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    await untilClicksLandAfterDrop();
  };
  const paymentDateSaved = { orderId: "miku", change: { paymentDate: "2026-03-20" } };
  const shippingDateCleared = { orderId: "miku", change: { shippingDate: null } };
  const markedShipped = { orderId: "miku", change: { status: "Shipped" } };

  test.each([
    {
      name: "the card is dropped on Shipped, then its Shipping Date is cleared",
      changes: [dropOnShipped, clearShippingDate],
      saved: [markedShipped, shippingDateCleared],
    },
    {
      name: "two dates change, then the card is dropped on Shipped",
      changes: [setPaymentDate, clearShippingDate, dropOnShipped],
      saved: [paymentDateSaved, shippingDateCleared, markedShipped],
    },
  ])("$name", async ({ changes, saved }) => {
    await renderBoard([dated]);

    for (const change of changes) await change();
    const sentBeforeAnswer = sentWrites();
    for (const index of saved.keys()) await settle(writes[index]);

    expect({ sentBeforeAnswer, sent: sentWrites() }).toEqual({
      sentBeforeAnswer: saved.slice(0, 1),
      sent: [...saved],
    });
  });
});

describe("an Overdue Order's card", () => {
  const overdue = (orderId: string) => within(card(orderId)).queryByText("Overdue") !== null;

  test("says Overdue, and loses it once dropped on Shipped, before the save answers", async () => {
    await renderBoard([
      order("miku", "Ordered", { releaseDate: { start: "2024-05-01", precision: "month" } }),
      order("rin", "Shipped", { releaseDate: { start: "2024-05-01", precision: "month" } }),
      order("len", "Ordered"),
    ]);
    const before = ["miku", "rin", "len"].filter(overdue);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    const dropped = overdue("miku");
    await settle(writes[0], "fail");

    expect({ before, dropped, failed: overdue("miku") }).toEqual({
      before: ["miku"],
      dropped: false,
      failed: true,
    });
  });
});

describe("a dashboard kanban card's Paid checkbox", () => {
  test("shows the Order's Paid: checked when Paid, unchecked when Unpaid", async () => {
    await renderBoard([order("miku", "Ordered", { paid: true }), order("len", "Shipped")]);

    expect(["miku", "len"].map(shownPaid)).toEqual(["true", "false"]);
  });

  test("a click on an Unpaid card pays it at once and keeps it paid while a refetch lands mid-write", async () => {
    const unpaid = order("rin", "Shipped");
    const { refetchLands } = await renderBoard([unpaid]);

    await clickPaid("rin");
    const clicked = shownPaid("rin");
    await refetchLands([unpaid]);
    const midWrite = shownPaid("rin");
    await settle(writes[0]);

    expect({ sent: sentWrites(), clicked, midWrite, afterWrite: shownPaid("rin") }).toEqual({
      sent: [{ orderId: "rin", change: { paid: true } }],
      clicked: "true",
      midWrite: "true",
      afterWrite: "true",
    });
  });

  test("a click on a paid card unpays it and leaves its status and column alone", async () => {
    await renderBoard([order("miku", "Shipped", { paid: true })]);

    await clickPaid("miku");
    await settle(writes[0]);

    expect({ sent: sentWrites(), paid: shownPaid("miku"), board: board() }).toEqual({
      sent: [{ orderId: "miku", change: { paid: false } }],
      paid: "false",
      board: { Ordered: [], Shipped: ["miku"], Owned: [] },
    });
  });
});

describe("a card on a full board", () => {
  const drawnBy = async (step: () => Promise<void>) => {
    drawnLinks.length = 0;
    await step();
    return [...new Set(drawnLinks)];
  };

  test("is drawn again for its own Paid, date, drop or read, and for no other card's", async () => {
    const orders = [
      order("miku", "Ordered"),
      order("luka", "Ordered"),
      order("rin", "Shipped", { paymentDate: "2026-03-10" }),
      order("len", "Shipped"),
    ];
    const { refetchLands } = await renderBoard(orders);

    const paid = await drawnBy(async () => {
      await clickPaid("rin");
      await settle(writes[0]);
    });
    const dated = await drawnBy(async () => {
      await pickPaymentDate("rin", /March 20th, 2026/);
      await settle(writes[1]);
    });
    const dropped = await drawnBy(() =>
      drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 }),
    );
    await settle(writes[2]);
    const read = await drawnBy(() =>
      refetchLands(
        server.map((each) => (each.orderId === "len" ? { ...each, title: "len deluxe" } : each)),
      ),
    );

    expect({ paid, dated, dropped, read }).toEqual({
      paid: ["rin preorder"],
      dated: ["rin preorder"],
      dropped: ["miku preorder"],
      read: ["len deluxe"],
    });
  });

  test("shows its total and its dates in the currency and the date format picked since", async () => {
    const { showIn } = await renderBoard([
      order("miku", "Ordered", {
        total: 123_400,
        releaseDate: { start: "2026-03-05", precision: "day" },
        paymentDate: "2026-03-10",
      }),
    ]);
    const shown = () => ({
      total: within(card("miku")).queryByText(/1,234/)?.textContent,
      release: shownDate("miku", "Release"),
      payment: shownDate("miku", "Payment"),
    });

    const before = shown();
    showIn({ currency: "JPY", dateFormat: "YYYY/MM/DD" });

    expect({ before, after: shown() }).toEqual({
      before: { total: "$1,234.00", release: "03/05/2026", payment: "03/10/2026" },
      after: { total: "¥1,234", release: "2026/03/05", payment: "2026/03/10" },
    });
  });

  test("sends what a second Paid click asks for while the first one saves", async () => {
    await renderBoard([order("miku", "Ordered"), order("rin", "Ordered")]);

    await clickPaid("miku");
    await clickPaid("miku");
    const shown = shownPaid("miku");
    await settle(writes[0]);
    await settle(writes[1]);

    expect({ shown, sent: sentWrites(), saved: shownPaid("miku") }).toEqual({
      shown: "false",
      sent: [
        { orderId: "miku", change: { paid: true } },
        { orderId: "miku", change: { paid: false } },
      ],
      saved: "false",
    });
  });
});

describe("a dropped card", () => {
  const columns = () => [
    order("miku", "Ordered"),
    order("rin", "Ordered"),
    order("len", "Ordered"),
    order("kaito", "Shipped"),
    order("meiko", "Shipped"),
  ];
  const shown = { Ordered: ["miku", "rin", "len"], Shipped: ["kaito", "meiko"], Owned: [] };
  const DOWN = [
    { x: 100, y: 10 },
    { x: 100, y: 170 },
  ] as const;

  test("in its own column keeps its new place, sends one move beside the card above, and a failed one returns it", async () => {
    await renderBoard(columns());

    await drag(handleOf("miku"), ...DOWN);
    const dropped = board();
    await settle(writes[0], "fail");

    expect({ sent: sentWrites(), dropped, failed: board() }).toEqual({
      sent: [{ orderId: "miku", change: { anchorId: "rin", placement: "after" } }],
      dropped: { ...shown, Ordered: ["rin", "miku", "len"] },
      failed: shown,
    });
  });

  test("in another column sends its status and its place together, and a failed one returns it", async () => {
    await renderBoard(columns());

    await drag(handleOf("rin"), { x: 100, y: 110 }, { x: 400, y: 10 });
    const dropped = board();
    await settle(writes[0], "fail");

    expect({ sent: sentWrites(), dropped, failed: board() }).toEqual({
      sent: [
        {
          orderId: "rin",
          change: { status: "Shipped", anchorId: "kaito", placement: "before" },
        },
      ],
      dropped: { Ordered: ["miku", "len"], Shipped: ["rin", "kaito", "meiko"], Owned: [] },
      failed: shown,
    });
  });

  test("in an empty column sends its status alone", async () => {
    await renderBoard(columns());

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 700, y: 50 });

    expect(sentWrites()).toEqual([{ orderId: "miku", change: { status: "Owned" } }]);
  });

  test("where it already was sends nothing", async () => {
    await renderBoard(columns());

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 100, y: 40 });

    expect({ sent: sentWrites(), board: board() }).toEqual({ sent: [], board: shown });
  });

  test("a second drop waits for the first, and a read puts every column in the server's order", async () => {
    const { refetchLands } = await renderBoard(columns());

    await drag(handleOf("miku"), ...DOWN);
    await drag(handleOf("len"), { x: 100, y: 210 }, { x: 400, y: 170 });
    const waiting = { sent: writes.length, board: board() };
    const releaseFetches = holdFetches();
    await settle(writes[0]);
    const second = sentWrites()[1];
    await settle(writes[1]);
    const saved = board();
    await releaseFetches();
    const [miku, rin, len, kaito, meiko] = columns();
    if (!miku || !rin || !len || !kaito || !meiko) throw new Error("an Order is missing");
    await refetchLands([rin, miku, meiko, kaito, { ...len, status: "Shipped" }]);

    expect(waiting.sent).toBe(1);
    expect(second).toMatchObject({ orderId: "len", change: { status: "Shipped" } });
    expect(saved).toEqual(waiting.board);
    expect(board()).toEqual({
      Ordered: ["rin", "miku"],
      Shipped: ["meiko", "kaito", "len"],
      Owned: [],
    });
  });
});

test("a read puts a card whose date changed where the server has it", async () => {
  const shipped = (orderId: string, shippingDate: string) =>
    order(orderId, "Shipped", { shippingDate });
  const { refetchLands } = await renderBoard([
    shipped("miku", "2026-03-10"),
    shipped("rin", "2026-03-09"),
  ]);

  await refetchLands([shipped("rin", "2026-03-12"), shipped("miku", "2026-03-10")]);

  expect([board().Shipped, shownDate("rin", "Shipped")]).toEqual([["rin", "miku"], "03/12/2026"]);
});

describe("the board's scrolling", () => {
  const SCROLL_CLASSES = [
    "overflow-auto",
    "overflow-scroll",
    "overflow-y-auto",
    "overflow-y-scroll",
  ];
  const scrollsVertically = (element: Element) =>
    SCROLL_CLASSES.some((name) => element.classList.contains(name)) ||
    (/\boverflow-x-(auto|scroll)\b/.test(element.className) &&
      !element.classList.contains("overflow-y-hidden"));
  const verticalScrollers = () =>
    [...document.querySelectorAll('[data-slot="kanban"], [data-slot="kanban"] *')].filter(
      scrollsVertically,
    );

  test("no part of the board scrolls vertically while its lanes load or after their cards arrive", async () => {
    server = [order("miku", "Ordered"), order("rin", "Ordered"), order("len", "Shipped")];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    });
    const release = holdFetches();
    render(
      <QueryClientProvider client={queryClient}>
        <Dashboard />
      </QueryClientProvider>,
    );
    const whileLoading = verticalScrollers().length;
    await release();

    expect({ whileLoading, cards: board().Ordered, loaded: verticalScrollers().length }).toEqual({
      whileLoading: 0,
      cards: ["miku", "rin"],
      loaded: 0,
    });
  });
});

describe("a finger that rests on a card", () => {
  const liftedByResting = async (control: Element) => {
    const at = { touches: [{ clientX: 100, clientY: 50 }] };
    fireEvent.touchStart(control, at);
    await elapse(400);
    const lifted = document.querySelector('[data-slot="kanban"][data-dragging="true"]') !== null;
    fireEvent.touchEnd(control);
    await frame();
    return lifted;
  };

  test("lifts it by its title and by the word beside a date, and leaves it on Paid and on a date", async () => {
    await renderBoard([order("miku", "Ordered")]);

    const lifted = {
      title: await liftedByResting(within(card("miku")).getByRole("link")),
      word: await liftedByResting(within(card("miku")).getByText("Payment")),
      paid: await liftedByResting(paidBox("miku")),
      date: await liftedByResting(dateButton("miku", "Payment")),
    };

    expect(lifted).toEqual({ title: true, word: true, paid: false, date: false });
  });
});

describe("a failed dashboard kanban write rolls back only its own change", () => {
  test("a failed status write returns its card and keeps another card's move that is still in flight", async () => {
    await renderBoard([
      order("miku", "Ordered"),
      order("luka", "Ordered"),
      order("rin", "Shipped"),
    ]);

    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
    await drag(handleOf("luka"), { x: 100, y: 10 }, { x: 700, y: 50 });
    const releaseFetches = holdFetches();
    await settle(writes[0], "fail");
    const afterFailure = board();
    await settle(writes[1]);
    await releaseFetches();

    expect({ sent: sentWrites(), afterFailure, afterRefetch: board() }).toEqual({
      sent: [
        { orderId: "miku", change: { status: "Shipped", anchorId: "rin", placement: "after" } },
        { orderId: "luka", change: { status: "Owned" } },
      ],
      afterFailure: { Ordered: ["miku"], Shipped: ["rin"], Owned: ["luka"] },
      afterRefetch: { Ordered: ["miku"], Shipped: ["rin"], Owned: ["luka"] },
    });
  });

  test("a failed date write restores its date and keeps another card's move that is still in flight", async () => {
    await renderBoard([
      order("miku", "Ordered"),
      order("rin", "Shipped", { paymentDate: "2026-03-10" }),
    ]);

    await pickPaymentDate("rin", /March 20th, 2026/);
    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 700, y: 50 });
    const releaseFetches = holdFetches();
    await settle(writes[0], "fail");
    const afterFailure = { board: board(), paid: shownDate("rin", "Payment") };
    await settle(writes[1]);
    await releaseFetches();

    expect({
      sent: sentWrites(),
      afterFailure,
      afterRefetch: { board: board(), paid: shownDate("rin", "Payment") },
    }).toEqual({
      sent: [
        { orderId: "rin", change: { paymentDate: "2026-03-20" } },
        { orderId: "miku", change: { status: "Owned" } },
      ],
      afterFailure: {
        board: { Ordered: [], Shipped: ["rin"], Owned: ["miku"] },
        paid: "03/10/2026",
      },
      afterRefetch: {
        board: { Ordered: [], Shipped: ["rin"], Owned: ["miku"] },
        paid: "03/10/2026",
      },
    });
  });
});
