import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route as itemsRoute } from "@/routes/(app)/items";
import { openFileRoutes, stubFetch } from "../../../test/app-route";
import { stopFakeTime } from "../../../test/fake-time";
import { stubOnScreen } from "../../../test/stage";

const TOTAL = 60;
const KEPT_LONGER_THAN_DEFAULT_MS = 10 * 60_000;

let sight: ReturnType<typeof stubOnScreen>;
beforeEach(() => {
  sight = stubOnScreen(false);
});
afterEach(() => {
  stopFakeTime();
  sight.restore();
});

const titlesOf = (name: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${name} ${index + 1}`);

const shown = () =>
  screen
    .queryAllByRole("link", { name: /^(?:Figure|miku) \d+$/u })
    .map((link) => link.textContent)
    .filter(Boolean);

async function openItems(url: string) {
  const asked: string[] = [];
  let answers = Promise.withResolvers<undefined>();
  answers.resolve();
  let isDown = false;
  let added: readonly string[] = [];
  stubFetch(async (request) => {
    const { search, searchParams } = new URL(request.url);
    asked.push(search);
    await answers.promise;
    if (isDown) return new Response("Internal failure", { status: 500 });
    const page = Number(searchParams.get("page"));
    const pageSize = Number(searchParams.get("pageSize"));
    const offset = (page - 1) * pageSize;
    const query = searchParams.get("query");
    const titles = query ? titlesOf(query, TOTAL) : [...added, ...titlesOf("Figure", TOTAL)];
    return Response.json({
      items: titles.slice(offset, offset + pageSize).map((title, index) => ({
        itemId: title,
        externalId: offset + index + 1,
        title,
        image: null,
        category: null,
        latestRelease: null,
        collectionCount: 0,
        onOrderCount: 0,
        wishlisted: false,
      })),
      totalCount: titles.length,
    });
  });
  const { queryClient, router } = await openFileRoutes(
    url,
    [[itemsRoute, "/items", "/items"]],
    ["/item/1"],
  );
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 24)));
  return {
    asked,
    queryClient,
    router,
    hold: () => {
      const held = Promise.withResolvers<undefined>();
      answers = held;
      return () => act(async () => held.resolve());
    },
    setDown: (down: boolean) => {
      isDown = down;
    },
    addFirst: (title: string) => {
      added = [title];
    },
  };
}

const reachEnd = () =>
  act(async () => {
    sight.setOnScreen(true);
    sight.setOnScreen(false);
  });

test("the end of the Item Database loads the next Items under the ones shown, until the last", async () => {
  const { asked } = await openItems("/items");
  expect(screen.queryByRole("button", { name: /^\d+$|page/u })).toBeNull();

  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", TOTAL)));

  await reachEnd();
  expect(asked).toEqual(["?page=1&pageSize=24", "?page=2&pageSize=24", "?page=3&pageSize=24"]);
  expect(screen.queryByText("Scroll to load more")).toBeNull();
});

test("an old link to a later page opens from the first Item", async () => {
  const { asked } = await openItems("/items?page=3&pageSize=10");
  expect(asked).toEqual(["?page=1&pageSize=24"]);
});

test("a new search keeps the old Items until it answers, and loads no more of them", async () => {
  const { asked, hold } = await openItems("/items");
  const answer = hold();
  await userEvent.type(screen.getByRole("textbox", { name: "Search the Item Database" }), "miku");
  await waitFor(() => expect(asked).toHaveLength(2));
  await reachEnd();
  expect(shown()).toEqual(titlesOf("Figure", 24));
  expect(asked).toEqual(["?page=1&pageSize=24", "?query=miku&page=1&pageSize=24"]);

  await answer();
  await waitFor(() => expect(shown()).toEqual(titlesOf("miku", 24)));
});

test("a next page that fails keeps the Items, and Retry loads it", async () => {
  const { setDown } = await openItems("/items");
  setDown(true);
  await reachEnd();
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(shown()).toEqual(titlesOf("Figure", 24));

  setDown(false);
  await userEvent.click(retry);
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));
});

test("Back from an Item page shows every Item that was loaded, before the server answers", async () => {
  const { hold, router } = await openItems("/items");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));

  jest.useFakeTimers();
  await act(() => router.navigate({ href: "/item/1" }));
  screen.getByText("Page /item/1");
  jest.advanceTimersByTime(KEPT_LONGER_THAN_DEFAULT_MS);
  hold();
  await act(async () => router.history.back());
  await act(async () => {});
  expect(shown()).toEqual(titlesOf("Figure", 48));
});

test("an Item added elsewhere between two pages shows no Item twice, then or after a search", async () => {
  const { addFirst } = await openItems("/items");
  addFirst("Figure 0");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 47)));
  screen.getByText("61 Items");

  await userEvent.type(screen.getByRole("textbox", { name: "Search the Item Database" }), "miku");
  await waitFor(() => expect(shown()).toEqual(titlesOf("miku", 24)));
});

test("reaching the end while the page refreshes keeps the refresh", async () => {
  const { addFirst, asked, hold, queryClient } = await openItems("/items");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));

  addFirst("Figure 0");
  const answer = hold();
  void queryClient.invalidateQueries();
  await waitFor(() => expect(asked).toHaveLength(3));
  await reachEnd();
  await answer();
  await waitFor(() => expect(shown()).toEqual(["Figure 0", ...titlesOf("Figure", 47)]));

  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(["Figure 0", ...titlesOf("Figure", TOTAL)]));
});
