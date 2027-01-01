import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { OutOfDateSign } from "@/components/out-of-date-sign";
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

const titlesOf = (name: string, count: number, first = 1) =>
  Array.from({ length: count }, (_, index) => `${name} ${first + index}`);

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
  let deleteFirstAfter = 0;
  let figures = titlesOf("Figure", TOTAL);
  stubFetch(async (request) => {
    const { search, searchParams } = new URL(request.url);
    asked.push(search);
    await answers.promise;
    if (isDown) return new Response("Internal failure", { status: 500 });
    const page = Number(searchParams.get("page"));
    const pageSize = Number(searchParams.get("pageSize"));
    const offset = (page - 1) * pageSize;
    const query = searchParams.get("query");
    const titles = query ? titlesOf(query, TOTAL) : figures;
    if (asked.length === deleteFirstAfter) figures = figures.slice(1);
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
    deleteFirstAfter: (requests: number) => {
      deleteFirstAfter = requests;
    },
    startAt: (first: number) => {
      figures = titlesOf("Figure", TOTAL - first + 1, first);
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
  const { asked, setDown } = await openItems("/items");
  setDown(true);
  await reachEnd();
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(shown()).toEqual(titlesOf("Figure", 24));

  setDown(false);
  await userEvent.click(retry);
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));
  expect(asked).toEqual(["?page=1&pageSize=24", "?page=2&pageSize=24", "?page=2&pageSize=24"]);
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

test.each([
  ["added", 0, "61 Items"],
  ["deleted", 2, "59 Items"],
])(
  "an Item %s elsewhere between two pages leaves every Item shown once, then and after a search",
  async (_change, first, count) => {
    const { startAt } = await openItems("/items");
    startAt(first);
    await reachEnd();
    await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48, first)));
    screen.getByText(count);

    await userEvent.type(screen.getByRole("textbox", { name: "Search the Item Database" }), "miku");
    await waitFor(() => expect(shown()).toEqual(titlesOf("miku", 24)));
  },
);

test("an Item deleted elsewhere while the pages refresh hides no other", async () => {
  const { deleteFirstAfter, queryClient } = await openItems("/items");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));

  deleteFirstAfter(3);
  await act(() => queryClient.invalidateQueries());
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48, 2)));
});

test("an Item deleted elsewhere hides no other when a search starts before the next page answers", async () => {
  const { asked, hold, queryClient, startAt } = await openItems("/items");
  startAt(2);
  const answer = hold();
  await reachEnd();
  await waitFor(() => expect(asked).toHaveLength(2));
  const searchBox = screen.getByRole("textbox", { name: "Search the Item Database" });
  await userEvent.type(searchBox, "miku");
  await waitFor(() => expect(asked).toHaveLength(3));
  await answer();
  await waitFor(() => expect(shown()).toEqual(titlesOf("miku", 24)));
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));

  await userEvent.clear(searchBox);
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48, 2)));
});

test("more Items loaded after a refresh failed bring the first ones up to date", async () => {
  const { queryClient, setDown, startAt } = await openItems("/items");
  render(
    <QueryClientProvider client={queryClient}>
      <OutOfDateSign />
    </QueryClientProvider>,
  );
  startAt(0);
  setDown(true);
  await act(() => queryClient.invalidateQueries());
  await screen.findByText("May be out of date");
  await reachEnd();
  const retry = await screen.findByRole("button", { name: "Retry" });
  await userEvent.click(retry);
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await screen.findByText("May be out of date");

  setDown(false);
  await userEvent.click(retry);
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48, 0)));
});

test("reaching the end while the page refreshes keeps the refresh", async () => {
  const { asked, hold, queryClient, startAt } = await openItems("/items");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48)));

  startAt(0);
  const answer = hold();
  void queryClient.invalidateQueries();
  await waitFor(() => expect(asked).toHaveLength(3));
  await reachEnd();
  await answer();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", 48, 0)));

  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(titlesOf("Figure", TOTAL + 1, 0)));
});
