import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import type { AnyRoute } from "@tanstack/react-router";
import { Route as listsRoute } from "@/routes/(app)/lists";
import { Route as listRoute } from "@/routes/(app)/lists_.$listId";
import { Route as trashRoute } from "@/routes/(app)/trash";
import { Route as wishlistRoute } from "@/routes/(app)/wishlist";
import { openFileRoutes, stubFetch } from "../../../test/app-route";
import { stubLoadedFonts, stubOnScreen } from "../../../test/stage";

const PAGE_SIZE = 25;
const TOTAL = 60;

type Place = {
  readonly place: string;
  readonly url: string;
  readonly route: readonly [route: AnyRoute, id: string, path: string];
  readonly reads: string;
  readonly row: (title: string) => object;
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

const PLACES: readonly Place[] = [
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
  },
  {
    place: "the Lists page",
    url: "/lists",
    route: [listsRoute, "/lists", "/lists"],
    reads: "/api/lists",
    row: (title) => ({ id: title, title, description: "", images: [], position: 0 }),
  },
  {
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
  },
  TRASH,
];

stubLoadedFonts();

let sight: ReturnType<typeof stubOnScreen>;
beforeEach(() => {
  sight = stubOnScreen(false);
});
afterEach(() => {
  sight.restore();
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
  const server = { titles: figures(1, TOTAL), asked: 0 };
  let answers = Promise.withResolvers<undefined>();
  answers.resolve();
  stubFetch(async (request) => {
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
    await answers.promise;
    return Response.json(page);
  });
  const { queryClient } = await openFileRoutes(url, [route]);
  await waitFor(() => expect(shown()).toEqual(figures(1, PAGE_SIZE)));
  return {
    server,
    queryClient,
    hold: () => {
      const held = Promise.withResolvers<undefined>();
      answers = held;
      return () => act(async () => held.resolve());
    },
  };
}

describe.each(PLACES)("$place", (place) => {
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
});

test("a row deleted elsewhere between two pages of Trash shows no row twice, then or after a refresh", async () => {
  const { server, queryClient } = await open(TRASH);

  server.titles = figures(0, TOTAL);
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(figures(1, 2 * PAGE_SIZE - 1)));

  await act(() => queryClient.invalidateQueries());
  await waitFor(() => expect(shown()).toEqual(figures(0, 2 * PAGE_SIZE - 1)));
});
