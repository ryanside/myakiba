import { afterEach, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { Restored } from "@myakiba/contracts/trash/schema";
import { toast } from "@/components/ui/toast";
import { createQueryClient } from "@/data/client";
import { forgetDeletions, undoNewest } from "@/data/undo";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { answerCollection } from "../../test/collection-list";
import { movedToTrash } from "../../test/deleted";
import { frame } from "../../test/kanban-drag";
import { order } from "../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../test/orders-list";

setDefaultTimeout(20_000);

const ROW_HEIGHT = 40;
let layout: ReturnType<typeof spyOn>;
let queryClient: QueryClient;

beforeEach(() => {
  queryClient = createQueryClient();
  layout = spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function getBoundingClientRect(this: HTMLElement) {
      const row = this.closest<HTMLElement>("tbody[data-index]");
      if (row) return new DOMRect(0, Number(row.dataset["index"]) * ROW_HEIGHT, 900, ROW_HEIGHT);
      // dnd-kit lays what is in hand over the row it left, inside the page's one fixed box.
      const box = this.parentElement?.style;
      if (box?.position !== "fixed") return new DOMRect();
      const [, y = "0"] = /translate3d\([^,]+, (-?[\d.]+)px/u.exec(box.transform) ?? [];
      return new DOMRect(0, Number.parseFloat(box.top) + Number(y), 900, ROW_HEIGHT);
    },
  );
});
afterEach(() => {
  layout.mockRestore();
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const PAGES = [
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
    path: "/collection",
    component: CollectionRoute.options.component as RouteComponent,
    validateSearch: collectionSearchSchema,
  },
] as const;

const LISTS = [
  { place: "Orders", url: "/orders", deleteOne: "Delete order" },
  { place: "Collection", url: "/collection", deleteOne: "Delete item" },
  { place: "an Order's own page", url: "/orders_/shown", deleteOne: "Remove item" },
] as const;

const ROWS = ["Alpha", "Beta", "Gamma", "Delta"];
const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

type Kind = "move" | "delete" | "restore";
type Write = { readonly kind: Kind; readonly answer: () => Promise<void> };

function kindOf(method: string, path: string): Kind | undefined {
  if (method === "PUT") return "move";
  if (method === "DELETE") return "delete";
  return path === "/api/trash/restore" ? "restore" : undefined;
}

function fakeServer() {
  let rows: readonly string[] = ROWS;
  let trashed: ReadonlySet<string> = new Set();
  const writes: Write[] = [];
  const live = () => rows.filter((id) => !trashed.has(id));

  const move = ({ movedIds, anchorId, placement }: PositionOrderInput): Response => {
    const named = anchorId === null ? movedIds : [...movedIds, anchorId];
    if (named.some((id) => !live().includes(id))) {
      return new Response("One or more rows not found", { status: 404 });
    }
    const rest = rows.filter((id) => !movedIds.includes(id));
    const end = placement === "before" ? 0 : rest.length;
    const place =
      anchorId === null ? end : rest.indexOf(anchorId) + (placement === "after" ? 1 : 0);
    rows = rest.toSpliced(place, 0, ...movedIds);
    return new Response("Moved");
  };
  const write = async (kind: Kind, request: Request): Promise<Response> => {
    if (kind === "move") return move((await request.json()) as PositionOrderInput);
    if (kind === "restore") {
      trashed = new Set();
      return Response.json(ALL_BACK);
    }
    const body = await request.text();
    const isNamed = (id: string) => body.includes(`"${id}"`) || request.url.endsWith(`/${id}`);
    trashed = trashed.union(new Set(ROWS.filter(isNamed)));
    return Response.json(movedToTrash());
  };

  stubFetch((request) => {
    const url = new URL(request.url);
    const kind = kindOf(request.method, url.pathname);
    if (kind) {
      return new Promise((resolve) => {
        writes.push({
          kind,
          answer: () =>
            act(async () => {
              resolve(await write(kind, request));
              await Bun.sleep(20);
            }),
        });
      });
    }
    if (url.pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (url.pathname.endsWith("/item-releases")) return Response.json([]);
    const items = live().map((id) => collectionItem({ id, itemTitle: id }));
    if (url.pathname.startsWith("/api/collection")) return answerCollection(url, items);
    if (readsOrderItems(url)) return answerOrderItems(url, items);
    if (url.pathname === "/api/orders/shown")
      return Response.json({ ...order, orderId: "shown", title: "An Order", itemCount: 4 });
    return answerOrders(
      url,
      live().map((orderId) => ({ ...order, orderId, title: orderId })),
    );
  });
  return { writes, live };
}

async function open({ url, deleteOne }: (typeof LISTS)[number]) {
  const user = userEvent.setup({ delay: null });
  const { writes, live } = fakeServer();
  await renderAppRoute(url, PAGES, queryClient);
  await screen.findByText("Beta");

  const shown = () =>
    [...document.querySelectorAll<HTMLElement>("tbody tr[data-row]")].map(
      (row) => row.dataset["row"],
    );
  const pick = async (title: string, action: string) => {
    const row = screen.getByText(title).closest("tr");
    if (!row) throw new Error(`No row holds ${title}`);
    await user.click(within(row).getByRole("button", { name: "Open menu" }));
    await user.click(await screen.findByRole("menuitem", { name: action }));
  };
  const waiting = (kind: Kind) =>
    waitFor(() => {
      const found = writes.findLast((write) => write.kind === kind);
      if (!found) throw new Error(`No ${kind} was sent`);
      return found;
    });
  return {
    shown,
    answer: async (...kinds: readonly Kind[]) => {
      const sent = await Promise.all(kinds.map(waiting));
      for (const { answer } of sent) await answer();
    },
    deleteRow: (title: string) => pick(title, deleteOne),
    moveToEnd: (title: string, end: "top" | "bottom") => pick(title, `Move to ${end}`),
    dragDown: async (title: string, steps: number) => {
      const handle = screen.getByRole("button", { name: `Reorder ${title}` });
      await act(async () => handle.focus());
      for (const code of ["Space", ...Array.from({ length: steps }, () => "ArrowDown"), "Space"]) {
        fireEvent.keyDown(handle, { code, key: code === "Space" ? " " : code });
        await frame();
      }
    },
    undo: () =>
      act(async () => {
        undoNewest();
        await frame();
      }),
    expectAsServer: async (rows: readonly string[]) => {
      await waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
        expect(queryClient.isFetching()).toBe(0);
      });
      await frame();
      expect(live()).toEqual([...rows]);
      expect(shown()).toEqual([...rows]);
    },
  };
}

describe.each(LISTS)("In Manual on $place", (page) => {
  test("Undo puts a row back between its neighbours", async () => {
    const list = await open(page);
    await list.deleteRow("Beta");
    await waitFor(() => expect(list.shown()).toEqual(["Alpha", "Gamma", "Delta"]));
    await list.answer("delete");
    await list.undo();
    await list.answer("restore");
    await list.expectAsServer(ROWS);
  });

  test("a row deleted while its move saves comes back where the move put it", async () => {
    const list = await open(page);
    await list.moveToEnd("Beta", "bottom");
    await list.deleteRow("Beta");
    await waitFor(() => expect(list.shown()).toEqual(["Alpha", "Gamma", "Delta"]));
    await list.answer("move", "delete");
    await list.expectAsServer(["Alpha", "Gamma", "Delta"]);

    await list.undo();
    await list.answer("restore");
    await list.expectAsServer(["Alpha", "Gamma", "Delta", "Beta"]);
  });

  test("a row whose delete saves before its move comes back where it was, and the move says it failed", async () => {
    const added = spyOn(toast, "add");
    const list = await open(page);
    await list.moveToEnd("Beta", "bottom");
    await list.deleteRow("Beta");
    await list.answer("delete", "move");
    await list.expectAsServer(["Alpha", "Gamma", "Delta"]);
    const errors = added.mock.calls.filter(([{ type }]) => type === "error");
    added.mockRestore();
    expect(errors).toHaveLength(1);

    await list.undo();
    await list.answer("restore");
    await list.expectAsServer(ROWS);
  });

  test("a row dropped below one that is deleted while the move saves does not jump back", async () => {
    const list = await open(page);
    await list.dragDown("Alpha", 2);
    await waitFor(() => expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha", "Delta"]));
    await list.deleteRow("Gamma");
    await waitFor(() => expect(list.shown()).toEqual(["Beta", "Alpha", "Delta"]));
    await list.answer("move");
    expect(list.shown().filter((id) => id !== "Gamma")).toEqual(["Beta", "Alpha", "Delta"]);
    await list.answer("delete");
    await list.expectAsServer(["Beta", "Alpha", "Delta"]);

    await list.undo();
    await list.answer("restore");
    await list.expectAsServer(["Beta", "Gamma", "Alpha", "Delta"]);
  });

  test.each([
    ["move", "restore"],
    ["restore", "move"],
  ] as const)(
    "an Undo while another row's move saves keeps both, the %s first",
    async (first, second) => {
      const list = await open(page);
      await list.deleteRow("Beta");
      await list.answer("delete");
      await list.moveToEnd("Delta", "top");
      await list.undo();
      await list.answer(first, second);
      await list.expectAsServer(["Delta", "Alpha", "Beta", "Gamma"]);
    },
  );
});
