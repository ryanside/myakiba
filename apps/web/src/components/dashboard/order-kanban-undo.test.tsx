import { afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { BoardSort } from "@myakiba/contracts/shared/board-sort";
import { toast } from "@/components/ui/toast";
import { createQueryClient, useRead, useResourceMutation } from "@/data/client";
import { dashboard } from "@/data/resources/dashboard";
import { deleteOrdersCommand } from "@/data/resources/orders";
import { forgetDeletions, undoNewest } from "@/data/undo";
import type { DashboardKanbanOrder } from "@/queries/dashboard";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { movedToTrash } from "../../../test/deleted";
import { countByStatus, uncutColumns } from "../../../test/kanban-columns";
import { cardsIn, drag, frame, stopDrags, stubKanbanLayout } from "../../../test/kanban-drag";
import OrderKanban from "./order-kanban";

setDefaultTimeout(30_000);
beforeAll(() => stubKanbanLayout(() => 100));

let queryClient: QueryClient;

afterEach(async () => {
  await stopDrags();
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  queryClient.clear();
});

const card = (orderId: string, status: DashboardKanbanOrder["status"]): DashboardKanbanOrder => ({
  orderId,
  title: `${orderId} preorder`,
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
});

const START = { Ordered: ["miku", "rin", "len"], Shipped: ["kaito", "meiko"] };

type Write = { readonly path: string; readonly answer: () => Promise<void> };

async function openBoard(sort: BoardSort) {
  let rows = [
    card("miku", "Ordered"),
    card("rin", "Ordered"),
    card("len", "Ordered"),
    card("kaito", "Shipped"),
    card("meiko", "Shipped"),
  ];
  let trashed: ReadonlySet<string> = new Set();
  const writes: Write[] = [];
  const live = () => rows.filter(({ orderId }) => !trashed.has(orderId));

  const write = async (request: Request, path: string): Promise<Response> => {
    if (request.method === "DELETE") {
      const { orderIds } = (await request.json()) as { readonly orderIds: readonly string[] };
      trashed = new Set(orderIds);
      return Response.json(movedToTrash());
    }
    if (path === "/api/trash/restore") {
      trashed = new Set();
      return Response.json({
        restored: 1,
        left: [],
        missing: 0,
        skipped: {
          itemsInAnotherOrder: 0,
          itemsGone: 0,
          ordersGone: 0,
          releasesGone: 0,
          listPlaces: 0,
        },
      });
    }
    const body = (await request.json()) as Partial<BoardMove> & {
      readonly movedIds?: readonly string[];
    };
    const id = body.movedIds?.[0] ?? path.split("/").at(-2);
    const moved = rows.flatMap((row) =>
      row.orderId === id ? [{ ...row, status: body.status ?? row.status }] : [],
    );
    const rest = rows.filter(({ orderId }) => orderId !== id);
    const anchor = rest.findIndex(({ orderId }) => orderId === body.anchorId);
    rows = rest.toSpliced(anchor + (body.placement === "after" ? 1 : 0), 0, ...moved);
    return new Response("Order moved");
  };

  stubFetch((request) => {
    const { pathname } = new URL(request.url);
    if (request.method === "GET")
      return Response.json({
        sort,
        orders: live(),
        columnTotals: countByStatus(live()),
      });
    return new Promise((resolve) => {
      writes.push({
        path: pathname,
        answer: () =>
          act(async () => {
            resolve(await write(request, pathname));
            await Bun.sleep(20);
          }),
      });
    });
  });

  function Page() {
    const { data } = useRead(dashboard.overview, { sort });
    const remove = useResourceMutation(deleteOrdersCommand);
    if (!data) return null;
    return (
      <>
        <button type="button" onClick={() => remove.run({ orderIds: new Set(["rin"]) })}>
          Delete rin
        </button>
        <OrderKanban
          {...uncutColumns(data.orders)}
          sort={sort}
          orders={data.orders}
          columnTotals={data.columnTotals}
          isLoading={false}
          currency="JPY"
          dateFormat="MM/DD/YYYY"
        />
      </>
    );
  }
  queryClient = createQueryClient();
  await renderAppRoute(
    "/dashboard",
    [{ path: "/dashboard", component: Page, validateSearch: () => ({}) }],
    queryClient,
  );
  await waitFor(() => expect(cardsIn("Ordered")).toHaveLength(3));

  const board = () => ({ Ordered: cardsIn("Ordered"), Shipped: cardsIn("Shipped") });
  return {
    writes,
    board,
    nextWrite: async (path: string) => {
      const sent = () => writes.findLast((each) => each.path.endsWith(path));
      await waitFor(() => expect(sent()).toBeDefined());
      return sent()?.answer();
    },
    expectAsServer: async (expected: typeof START) => {
      await waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
        expect(queryClient.isFetching()).toBe(0);
      });
      await frame();
      const column = (status: string) =>
        live().flatMap((row) => (row.status === status ? [row.orderId] : []));
      expect({ Ordered: column("Ordered"), Shipped: column("Shipped") }).toEqual(expected);
      expect(board()).toEqual(expected);
    },
  };
}

const handleOf = (orderId: string) => {
  const handle = document.querySelector(
    `[data-slot="kanban-item"][data-value="${orderId}"] [data-slot="kanban-item-handle"]`,
  );
  if (!handle) throw new Error(`The board shows no ${orderId}`);
  return handle;
};
const undo = () =>
  act(async () => {
    undoNewest();
    await frame();
  });
const deleteRin = async () => {
  // dnd-kit swallows a click in the 50 ms after a drop.
  await act(() => Bun.sleep(60));
  fireEvent.click(screen.getByRole("button", { name: "Delete rin" }));
  await frame();
};

test.each(["date", "manual"] as const)(
  "By %s, an Order that comes back from Trash is in its place on the open board",
  async (sort) => {
    const { nextWrite, expectAsServer } = await openBoard(sort);
    await deleteRin();
    await nextWrite("/orders");
    await expectAsServer({ ...START, Ordered: ["miku", "len"] });
    await undo();
    await nextWrite("/restore");
    await expectAsServer(START);
  },
);

describe("in Manual, a drop that still saves", () => {
  test("goes out before the delete of the card it is beside, and both hold after an Undo", async () => {
    const { writes, board, nextWrite, expectAsServer } = await openBoard("manual");
    await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 100, y: 170 });
    await deleteRin();
    expect(writes.map(({ path }) => path)).toEqual(["/api/orders/order"]);
    expect(board().Ordered).toEqual(["rin", "miku", "len"]);

    await nextWrite("/order");
    await nextWrite("/orders");
    await expectAsServer({ ...START, Ordered: ["miku", "len"] });
    await undo();
    await nextWrite("/restore");
    await expectAsServer({ ...START, Ordered: ["rin", "miku", "len"] });
  });

  test.each([
    ["/board-move", "/restore"],
    ["/restore", "/board-move"],
  ])("holds beside an Undo, with %s answered before %s", async (first, second) => {
    const { nextWrite, expectAsServer } = await openBoard("manual");
    await deleteRin();
    await nextWrite("/orders");
    await waitFor(() => expect(cardsIn("Ordered")).toEqual(["miku", "len"]));
    await drag(handleOf("len"), { x: 100, y: 110 }, { x: 400, y: 170 });
    await undo();
    await nextWrite(first);
    await nextWrite(second);
    await expectAsServer({ Ordered: ["miku", "rin"], Shipped: ["kaito", "len", "meiko"] });
  });
});
