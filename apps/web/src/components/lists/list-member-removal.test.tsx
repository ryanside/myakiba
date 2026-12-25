import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import type { Restored } from "@myakiba/contracts/trash/schema";
import * as z from "zod";
import { toast, Toaster } from "@/components/ui/toast";
import { createQueryClient } from "@/data/client";
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { Route } from "@/routes/(app)/lists_.$listId";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { movedToTrash } from "../../../test/deleted";
import { frame } from "../../../test/kanban-drag";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

const ListPage = Route.options.component as RouteComponent;
const RealIntersectionObserver = globalThis.IntersectionObserver;
const realRect = HTMLElement.prototype.getBoundingClientRect;

/** Reports whatever it watches as on screen, so the page loads the whole List. */
class AlwaysOnScreen extends RealIntersectionObserver {
  readonly #report: IntersectionObserverCallback;
  #timer: ReturnType<typeof setInterval> | undefined;
  constructor(report: IntersectionObserverCallback) {
    super(report);
    this.#report = report;
  }
  override observe(target: Element) {
    const entry = { isIntersecting: true, target } as IntersectionObserverEntry;
    this.#timer = setInterval(() => this.#report([entry], this), 5);
  }
  override disconnect() {
    clearInterval(this.#timer);
  }
}

let queryClient: QueryClient;

beforeEach(() => {
  globalThis.IntersectionObserver = AlwaysOnScreen;
  queryClient = createQueryClient();
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
});

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
  queryClient.clear();
  globalThis.IntersectionObserver = RealIntersectionObserver;
  HTMLElement.prototype.getBoundingClientRect = realRect;
  Reflect.deleteProperty(document, "fonts");
});

const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

const namesOf = (count: number) =>
  Array.from({ length: count }, (_, index) => `Figure ${String(index + 1).padStart(2, "0")}`);

/** Lays the tiles out in one row, so the arrow keys can drag a tile past its neighbours. */
function layTilesInARow() {
  const step = 100;
  const tileOf = (element: HTMLElement): HTMLElement | null => {
    const parent = element.parentElement;
    if (!parent || parent.matches("ul,[aria-busy]")) return parent && element;
    return tileOf(parent);
  };
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(this: HTMLElement) {
    const tile = tileOf(this);
    const place = tile ? [...(tile.parentElement?.children ?? [])].indexOf(tile) : 0;
    return DOMRect.fromRect({ x: place * step, y: 0, width: step, height: step });
  };
}

function fakeServer(allNames: readonly string[]) {
  let names = allNames;
  let removed: ReadonlySet<string> = new Set();
  let reads = Promise.withResolvers<undefined>();
  reads.resolve();
  const deletes: {
    readonly memberIds: readonly string[];
    readonly answer: (ok: boolean) => void;
  }[] = [];

  stubFetch(async (request) => {
    const url = new URL(request.url);
    if (request.method === "DELETE") {
      const { memberIds }: { memberIds: string[] } = await request.json();
      const { promise, resolve } = Promise.withResolvers<boolean>();
      deletes.push({ memberIds, answer: resolve });
      if (!(await promise)) return new Response("No", { status: 500 });
      removed = removed.union(new Set(memberIds));
      return Response.json(movedToTrash(memberIds.length, "Grails"));
    }
    if (url.pathname === "/api/trash/restore") {
      removed = new Set();
      return Response.json(ALL_BACK);
    }
    if (request.method === "PATCH") {
      const { movedIds, anchorId, placement }: PositionOrderInput = await request.json();
      const rest = names.filter((name) => !movedIds.includes(name));
      const anchor = rest.indexOf(anchorId ?? "");
      names = rest.toSpliced(anchor + (placement === "after" ? 1 : 0), 0, ...movedIds);
      return Response.json({ moved: true });
    }
    if (!url.pathname.endsWith("/members"))
      return Response.json({ id: "list-1", title: "Grails", description: "" });
    const limit = Number(url.searchParams.get("limit"));
    const offset = Number(url.searchParams.get("offset"));
    const held = names.filter((name) => !removed.has(name));
    const answer = {
      items: held.slice(offset, offset + limit).map((name) => ({
        id: name,
        type: "item",
        targetId: name,
        itemExternalId: null,
        title: name,
        image: null,
      })),
      totalCount: held.length,
      limit,
      offset,
    };
    await reads.promise;
    return Response.json(answer);
  });

  return {
    deletes,
    answerDelete: async (outcome: "saved" | "failed", of?: string) => {
      const sent = () =>
        deletes.findLast(({ memberIds }) => of === undefined || memberIds.includes(of));
      await waitFor(() => expect(sent()).toBeDefined());
      await act(async () => {
        sent()?.answer(outcome === "saved");
        await Bun.sleep(20);
      });
    },
    holdReads: () => {
      reads = Promise.withResolvers();
    },
    answerReads: () => act(async () => reads.resolve()),
  };
}

const shown = () =>
  screen
    .queryAllByRole("button", { name: /^Remove Figure \d+ from List$/u })
    .map((button) =>
      button.getAttribute("aria-label")?.slice("Remove ".length, -" from List".length),
    );

const removeButton = (name: string) =>
  screen.getByRole("button", { name: `Remove ${name} from List` });

async function openList(names: readonly string[]) {
  const server = fakeServer(names);
  function Page() {
    useUndoKeys();
    return (
      <Toaster>
        <ListPage />
      </Toaster>
    );
  }
  const { goTo } = await renderAppRoute(
    "/lists_/list-1",
    [
      { path: "/lists_/$listId", component: Page, validateSearch: z.object({}) },
      { path: "/elsewhere", component: () => "Another page", validateSearch: z.object({}) },
    ],
    queryClient,
  );
  await waitFor(() => expect(shown()).toEqual([...names]));
  const user = userEvent.setup({ delay: null });
  return {
    ...server,
    user,
    remove: (name: string) => user.click(removeButton(name)),
    removeSelected: async (...chosen: readonly string[]) => {
      for (const name of chosen)
        await user.click(screen.getByRole("checkbox", { name: `Select ${name}` }));
      await user.click(within(screen.getByRole("toolbar")).getByText("Remove from List"));
    },
    leaveAndReturn: async () => {
      act(() => goTo("/elsewhere"));
      await screen.findByText("Another page");
      act(() => goTo("/lists_/list-1"));
      await waitFor(() => expect(shown()).not.toEqual([]));
    },
    dragLeft: async (name: string, steps: number) => {
      const handle = screen.getByRole("button", { name: `Reorder ${name}` });
      await act(async () => handle.focus());
      for (const code of ["Space", ...Array.from({ length: steps }, () => "ArrowLeft"), "Space"]) {
        fireEvent.keyDown(handle, { code, key: code === "Space" ? " " : code });
        await frame();
      }
    },
  };
}

const without = (names: readonly string[], ...gone: readonly string[]) =>
  names.filter((name) => !gone.includes(name));

const settled = () =>
  waitFor(() => {
    expect(queryClient.isMutating()).toBe(0);
    expect(queryClient.isFetching()).toBe(0);
  });

describe("Removing from a List", () => {
  test("the row is gone and the count is down before the server answers, and one press removes one row", async () => {
    const names = namesOf(60);
    const list = await openList(names);
    await list.remove("Figure 02");
    await waitFor(() => expect(shown()).toEqual(without(names, "Figure 02")));
    screen.getByText("59 in this List");

    await list.user.click(removeButton("Figure 03"));
    expect(list.deletes.map(({ memberIds }) => memberIds)).toEqual([["Figure 02"]]);

    await list.answerDelete("saved");
    await settled();
    expect(shown()).toEqual(without(names, "Figure 02"));
    screen.getByText("59 in this List");
  });

  test("a failed removal puts its rows back at their places, on each page, before the List is read again", async () => {
    const names = namesOf(60);
    const chosen = ["Figure 01", "Figure 02", "Figure 25", "Figure 26", "Figure 60"];
    const list = await openList(names);
    await list.removeSelected(...chosen);
    await waitFor(() => expect(shown()).toEqual(without(names, ...chosen)));
    screen.getByText("55 in this List");

    list.holdReads();
    await list.answerDelete("failed");
    await waitFor(() => expect(shown()).toEqual(names));
    screen.getByText("60 in this List");
    await screen.findByText("Failed to remove from List");
    await list.answerReads();
    await settled();
    expect(shown()).toEqual(names);
  });

  test("the last row leaves an empty List at once, and a failure brings it back", async () => {
    const list = await openList(["Figure 01"]);
    await list.remove("Figure 01");
    await screen.findByText("This List is empty");

    list.holdReads();
    await list.answerDelete("failed");
    await waitFor(() => expect(shown()).toEqual(["Figure 01"]));
    expect(screen.queryByText("This List is empty")).toBeNull();
    await list.answerReads();
  });

  test("the only row of the last page leaves at once, and stays gone", async () => {
    const names = namesOf(26);
    const list = await openList(names);
    await list.remove("Figure 26");
    await waitFor(() => expect(shown()).toEqual(namesOf(25)));
    await list.answerDelete("saved");
    await settled();
    expect(shown()).toEqual(namesOf(25));
    screen.getByText("25 in this List");
  });

  test("an Undo while the List is read again brings the row back once, at its place", async () => {
    const names = namesOf(60);
    const list = await openList(names);
    await list.remove("Figure 30");
    list.holdReads();
    await list.answerDelete("saved");
    await screen.findByText("Removed from List");

    const everShown: (string | undefined)[][] = [];
    const watcher = new MutationObserver(() => everShown.push(shown()));
    watcher.observe(document.body, { subtree: true, childList: true });
    await list.user.keyboard("{Meta>}z{/Meta}");
    await screen.findByText("Back in List");
    await list.answerReads();
    await waitFor(() => expect(shown()).toEqual(names));
    await settled();
    watcher.disconnect();

    expect(shown()).toEqual(names);
    screen.getByText("60 in this List");
    expect(everShown.filter((rows) => new Set(rows).size !== rows.length)).toEqual([]);
  });

  test("a removal that fails while a later one is still out puts its row back between its neighbours", async () => {
    const names = namesOf(4);
    const list = await openList(names);
    await list.remove("Figure 02");
    await list.leaveAndReturn();
    await list.remove("Figure 01");
    await waitFor(() => expect(shown()).toEqual(["Figure 03", "Figure 04"]));

    list.holdReads();
    await list.answerDelete("failed", "Figure 02");
    await waitFor(() => expect(shown()).toEqual(["Figure 02", "Figure 03", "Figure 04"]));
    screen.getByText("3 in this List");
    await list.answerDelete("saved", "Figure 01");
    await list.answerReads();
    await settled();
    expect(shown()).toEqual(["Figure 02", "Figure 03", "Figure 04"]);
    screen.getByText("3 in this List");
  });

  test.each([
    { order: "the first one first", failing: ["Figure 25", "Figure 24"] },
    { order: "the last one first", failing: ["Figure 24", "Figure 25"] },
  ])(
    "two removals that both fail, $order, put every row back at its place, across a page's edge",
    async ({ failing }) => {
      const names = namesOf(60);
      const list = await openList(names);
      await list.removeSelected("Figure 25", "Figure 26", "Figure 27");
      await list.leaveAndReturn();
      await list.removeSelected("Figure 01", "Figure 24", "Figure 28");
      const removed = [1, 24, 25, 26, 27, 28].map((n) => `Figure ${String(n).padStart(2, "0")}`);
      await waitFor(() => expect(shown()).toEqual(without(names, ...removed)));
      screen.getByText("54 in this List");

      list.holdReads();
      for (const name of failing) await list.answerDelete("failed", name);
      await waitFor(() => expect(shown()).toEqual(names));
      screen.getByText("60 in this List");
      await list.answerReads();
    },
  );

  test("a row moved while a removal is out keeps its new place when the removal fails", async () => {
    const names = namesOf(4);
    const list = await openList(names);
    await list.remove("Figure 02");
    await list.leaveAndReturn();
    layTilesInARow();
    await list.dragLeft("Figure 04", 2);
    const moved = ["Figure 04", "Figure 01", "Figure 03"];
    await waitFor(() => expect(shown()).toEqual(moved));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(shown()).toEqual(moved);

    list.holdReads();
    await list.answerDelete("failed");
    await waitFor(() =>
      expect(shown()).toEqual(["Figure 04", "Figure 01", "Figure 02", "Figure 03"]),
    );
    await list.answerReads();
  });
});
