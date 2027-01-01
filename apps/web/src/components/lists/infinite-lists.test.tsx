import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnyRoute } from "@tanstack/react-router";
import { OutOfDateSign } from "@/components/out-of-date-sign";
import { Toaster } from "@/components/ui/toast";
import { forgetWrites, runWrite } from "@/data/client";
import { listsMove } from "@/data/resources/lists";
import { Route as listsRoute } from "@/routes/(app)/lists";
import { Route as listRoute } from "@/routes/(app)/lists_.$listId";
import { Route as trashRoute } from "@/routes/(app)/trash";
import { Route as wishlistRoute } from "@/routes/(app)/wishlist";
import { openFileRoutes, stubFetch } from "../../../test/app-route";
import { frame } from "../../../test/kanban-drag";
import { stubLoadedFonts, stubOnScreen } from "../../../test/stage";

const PAGE_SIZE = 25;
const TOTAL = 60;

type Place = {
  readonly place: string;
  readonly url: string;
  readonly route: readonly [route: AnyRoute, id: string, path: string];
  readonly reads: string;
  readonly row: (title: string) => object;
  readonly count?: (count: number) => string;
};

const TRASH: Place = {
  place: "Trash",
  url: "/trash",
  route: [trashRoute, "/trash", "/trash"],
  reads: "/api/trash",
  row: (title) => ({
    id: title,
    kind: "collectionItem",
    title,
    itemCount: null,
    deletedAt: new Date().toISOString(),
  }),
};

const LISTS: Place = {
  place: "the Lists page",
  url: "/lists",
  route: [listsRoute, "/lists", "/lists"],
  reads: "/api/lists",
  row: (title) => ({ id: title, title, description: "", images: [], position: 0 }),
  count: (count) => `${count} Lists`,
};

const LIST: Place = {
  place: "a List's page",
  url: "/lists/list-1",
  route: [listRoute, "/lists_/$listId", "/lists/$listId"],
  reads: "/api/lists/list-1/members",
  row: (title) => ({
    id: title,
    type: "item",
    targetId: title,
    itemExternalId: null,
    title,
    image: null,
  }),
  count: (count) => `${count} in this List`,
};

const ORDERED_PLACES: readonly Place[] = [
  {
    place: "the Wishlist",
    url: "/wishlist",
    route: [wishlistRoute, "/wishlist", "/wishlist"],
    reads: "/api/wishlist",
    row: (title) => ({
      id: title,
      itemId: title,
      itemExternalId: null,
      title,
      image: null,
      category: null,
      latestRelease: null,
    }),
    count: (count) => `${count} Items`,
  },
  LISTS,
  LIST,
];

const ROW_HEIGHT = 60;
const realRect = HTMLElement.prototype.getBoundingClientRect;

stubLoadedFonts();

let sight: ReturnType<typeof stubOnScreen>;
beforeEach(() => {
  sight = stubOnScreen(false);
});
afterEach(() => {
  sight.restore();
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

const figures = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => `Figure ${from + index}`);

const shown = () => screen.queryAllByText(/^Figure \d+$/u).map((title) => title.textContent);

const reachEnd = () =>
  act(async () => {
    sight.setOnScreen(true);
    sight.setOnScreen(false);
  });

async function open({ url, route, reads, row }: Place) {
  const server = { titles: figures(1, TOTAL), asked: 0, holdFrom: 0, delayMs: 0, isDown: false };
  const written = Promise.withResolvers<undefined>();
  let answers = Promise.withResolvers<undefined>();
  answers.resolve();
  stubFetch(async (request) => {
    if (request.method !== "GET") {
      await written.promise;
      return Response.json({});
    }
    const { pathname, searchParams } = new URL(request.url);
    if (pathname !== reads)
      return Response.json({ id: "list-1", title: "Grails", description: "" });
    const offset = Number(searchParams.get("offset"));
    const limit = Number(searchParams.get("limit"));
    const page = {
      items: server.titles.slice(offset, offset + limit).map(row),
      totalCount: server.titles.length,
      limit,
      offset,
    };
    server.asked += 1;
    if (server.asked >= server.holdFrom) await answers.promise;
    if (server.delayMs) await Bun.sleep(server.delayMs);
    if (server.isDown) return new Response("Internal failure", { status: 500 });
    return Response.json(page);
  });
  const { queryClient } = await openFileRoutes(url, [route]);
  await waitFor(() => expect(shown()).toEqual(figures(1, PAGE_SIZE)));
  return {
    server,
    queryClient,
    finishWrite: () => written.resolve(),
    hold: (from = 0) => {
      server.holdFrom = from;
      const held = Promise.withResolvers<undefined>();
      answers = held;
      return () => act(async () => held.resolve());
    },
  };
}

describe.each([...ORDERED_PLACES, TRASH])("$place", (place) => {
  test("reaching the end while the page refreshes keeps the refresh", async () => {
    const { server, queryClient, hold } = await open(place);

    server.titles = figures(2, TOTAL);
    const answer = hold();
    void queryClient.invalidateQueries();
    await waitFor(() => expect(server.asked).toBe(2));
    await reachEnd();
    await answer();
    await waitFor(() => expect(shown()).toEqual(figures(2, PAGE_SIZE + 1)));

    await reachEnd();
    await waitFor(() => expect(shown()).toEqual(figures(2, 2 * PAGE_SIZE + 1)));
  });

  test.each([
    ["added", 0],
    ["deleted", 2],
  ])("a row %s elsewhere between two pages leaves every row shown once", async (_change, first) => {
    const { server } = await open(place);

    server.titles = figures(first, TOTAL);
    await reachEnd();
    await waitFor(() => expect(shown()).toEqual(figures(first, first + 2 * PAGE_SIZE - 1)));
    if (place.count) screen.getByText(place.count(TOTAL - first + 1));
  });
});

function stackRows() {
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(this: HTMLElement) {
    const [title] = /Figure \d+/u.exec(this.textContent) ?? [];
    return DOMRect.fromRect({
      y: title ? shown().indexOf(title) * ROW_HEIGHT : 0,
      width: 200,
      height: ROW_HEIGHT,
    });
  };
}

async function dragToEnd() {
  stackRows();
  const handle = screen.getByRole("button", { name: `Reorder Figure ${PAGE_SIZE - 1}` });
  const press = async (key: string) => {
    fireEvent.keyDown(handle, { code: key, key });
    await frame();
  };
  act(() => handle.focus());
  await press("Space");
  await press("ArrowDown");
  return () => press("Escape");
}

describe.each(ORDERED_PLACES)("$place", (place) => {
  test("dragging a row to the end with the keyboard while the page refreshes keeps the refresh", async () => {
    const { server, queryClient, hold } = await open(place);

    server.titles = figures(2, TOTAL);
    const answer = hold();
    void queryClient.invalidateQueries();
    await waitFor(() => expect(server.asked).toBe(2));
    const stop = await dragToEnd();
    await answer();
    await screen.findByText(`Figure ${2 * PAGE_SIZE}`);
    await stop();
    await waitFor(() => expect(shown()).toEqual(figures(2, 2 * PAGE_SIZE + 1)));
  });
});

test("a row deleted elsewhere between two pages of Trash shows no row twice, then or after a refresh", async () => {
  const { server, queryClient } = await open(TRASH);

  server.titles = figures(0, TOTAL);
  await reachEnd();
  await waitFor(() => expect(shown()).toContain(`Figure ${2 * PAGE_SIZE - 1}`));
  expect(new Set(shown()).size).toBe(shown().length);

  await act(() => queryClient.invalidateQueries());
  await waitFor(() => expect(shown()).toEqual(figures(0, 2 * PAGE_SIZE - 1)));
});

test("after a failed keyboard drag, the list's Retry refreshes a page whose refresh failed since", async () => {
  const { server, queryClient } = await open(LISTS);
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster />
      <OutOfDateSign />
    </QueryClientProvider>,
  );
  server.isDown = true;
  await dragToEnd();
  const message = await screen.findByText(/Your saved order has not changed\.$/);
  const toastBox = message.closest<HTMLElement>("[data-slot=toast]");
  if (!toastBox) throw new Error("The message is not in a toast.");
  expect(toastBox.textContent).toContain("Could not load more");
  expect(within(toastBox).queryByRole("button", { name: "Retry" })).toBeNull();
  server.titles = ["Figure 101", ...figures(2, TOTAL)];
  await act(() => queryClient.invalidateQueries());
  await screen.findByText("May be out of date");

  server.isDown = false;
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(shown()).toEqual(["Figure 101", ...figures(2, 2 * PAGE_SIZE)]));
});

test("signing out while a keyboard drag waits for a refresh reads nothing more", async () => {
  const { server, queryClient, hold } = await open(LISTS);
  const answer = hold();
  void queryClient.invalidateQueries();
  await waitFor(() => expect(server.asked).toBe(2));
  await dragToEnd();

  act(() => {
    forgetWrites(queryClient);
    queryClient.clear();
    cleanup();
  });
  await answer();
  await frame();
  expect(server.asked).toBe(2);
  expect(queryClient.getQueryCache().getAll()).toEqual([]);
});

test("the end of the Lists stops loading when a List is added elsewhere while a move saves", async () => {
  const { server, queryClient, finishWrite } = await open(LISTS);
  server.titles = figures(0, PAGE_SIZE + 1);
  server.delayMs = 5;
  const saving = runWrite(queryClient, listsMove, {
    movedIds: ["Figure 2"],
    anchorId: "Figure 1",
    placement: "before",
  });
  await waitFor(() => expect(shown()[0]).toBe("Figure 2"));

  act(() => sight.setOnScreen(true));
  await waitFor(() => expect(shown()).toContain(`Figure ${PAGE_SIZE + 1}`));
  await act(() => Bun.sleep(100));
  act(() => sight.setOnScreen(false));
  expect(server.asked).toBe(2);

  finishWrite();
  await act(() => saving);
  await waitFor(() => expect(shown()).toEqual(figures(0, PAGE_SIZE + 1)));
});

test("removing a row that a page load repeated lowers the count by one", async () => {
  const { server, hold } = await open(LIST);
  server.titles = figures(0, TOTAL);
  const answer = hold(3);
  await reachEnd();
  await screen.findByText(`Figure ${2 * PAGE_SIZE - 1}`);
  await userEvent.click(
    screen.getByRole("button", { name: `Remove Figure ${PAGE_SIZE} from List` }),
  );
  await waitFor(() => expect(shown()).not.toContain(`Figure ${PAGE_SIZE}`));
  screen.getByText(`${TOTAL} in this List`);
  await answer();
});

test("the end of Trash reached while a restore saves keeps the restored row off the page", async () => {
  const { server, finishWrite } = await open(TRASH);
  await userEvent.click(screen.getByRole("button", { name: "Restore Figure 3" }));
  await waitFor(() => expect(shown()).not.toContain("Figure 3"));

  await reachEnd();
  await act(() => Bun.sleep(50));
  expect(shown()).not.toContain("Figure 3");

  const { asked } = server;
  server.titles = server.titles.filter((title) => title !== "Figure 3");
  finishWrite();
  await waitFor(() => expect(server.asked).toBeGreaterThan(asked));
  await reachEnd();
  await waitFor(() => expect(shown()).toHaveLength(2 * PAGE_SIZE));
  expect(shown()).not.toContain("Figure 3");
});
