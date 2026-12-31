import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route as sectionRoute } from "@/routes/(app)/analytics_.$sectionName";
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

const numbered = (name: string, count: number, first = 1) =>
  Array.from({ length: count }, (_, index) => `${index + 1} ${name} ${first + index}`);

const shown = () =>
  screen.getAllByRole("row").flatMap((row) => {
    const [, rank, name] = within(row).queryAllByRole("cell");
    return rank && name ? [`${rank.textContent} ${name.textContent}`] : [];
  });

const isDimmed = () => screen.getByRole("table").closest("[aria-busy=true]") !== null;

async function openSection(url: string) {
  const asked: string[] = [];
  let answers = Promise.withResolvers<undefined>();
  answers.resolve();
  let isDown = false;
  let added: readonly number[] = [];
  stubFetch(async (request) => {
    const { pathname, search, searchParams } = new URL(request.url);
    if (pathname !== "/api/analytics/artists") return Response.json({ items: [], totalCount: 0 });
    asked.push(search);
    await answers.promise;
    if (isDown) return new Response("Internal failure", { status: 500 });
    const offset = Number(searchParams.get("offset"));
    const limit = Number(searchParams.get("limit"));
    const name = searchParams.has("sort") ? "Sorted" : "Artist";
    const artists = [...added, ...Array.from({ length: TOTAL }, (_, index) => index + 1)];
    const totalCount = artists.length;
    return Response.json({
      analytics: {
        rows: artists.slice(offset, offset + limit).map((artist) => ({
          id: `artist-${artist}`,
          name: `${name} ${artist}`,
          itemCount: 1,
          totalSpent: 1000,
        })),
        totalCount,
        kpis: {
          uniqueCount: totalCount,
          totalItemCount: 90,
          totalSpent: 60_000,
          averageSpent: 1000,
        },
      },
    });
  });
  const { queryClient, router } = await openFileRoutes(
    url,
    [[sectionRoute, "/analytics_/$sectionName", "/analytics/$sectionName"]],
    ["/collection"],
  );
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 24)));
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
    addFirst: (artist: number) => {
      added = [artist];
    },
  };
}

const reachEnd = () =>
  act(async () => {
    sight.setOnScreen(true);
    sight.setOnScreen(false);
  });

test("the end of a section loads the next rows under the ones shown, numbered on, and an open row stays open", async () => {
  const { asked, hold } = await openSection("/analytics/artists");
  expect(screen.queryByRole("button", { name: /^\d+$|page/u })).toBeNull();
  await userEvent.click(screen.getByText("Artist 2"));
  await screen.findByText("View in collection");

  const answer = hold();
  await reachEnd();
  await screen.findByText("Loading more");
  expect(isDimmed()).toBe(false);
  await answer();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48)));
  screen.getByText("View in collection");

  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", TOTAL)));
  await reachEnd();
  expect(asked).toEqual(["?limit=24&offset=0", "?limit=24&offset=24", "?limit=24&offset=48"]);
  expect(screen.queryByText("Scroll to load more")).toBeNull();
});

test("sorting keeps the rows, dimmed, until it answers from the first row again", async () => {
  const { asked, hold } = await openSection("/analytics/artists");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48)));

  const answer = hold();
  await userEvent.click(screen.getByRole("button", { name: /^Sort by name/u }));
  await waitFor(() => expect(isDimmed()).toBe(true));
  await reachEnd();
  expect(shown()).toEqual(numbered("Artist", 48));

  await answer();
  await waitFor(() => expect(shown()).toEqual(numbered("Sorted", 24)));
  expect(isDimmed()).toBe(false);
  expect(asked.slice(2)).toEqual(["?limit=24&offset=0&sort=name&order=asc"]);
});

test("an old link to a later page opens from the first row", async () => {
  const { asked } = await openSection("/analytics/artists?limit=10&offset=48");
  expect(asked).toEqual(["?limit=24&offset=0"]);
});

test("a next page that fails keeps the rows, and Retry loads it", async () => {
  const { setDown } = await openSection("/analytics/artists");
  setDown(true);
  await reachEnd();
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(shown()).toEqual(numbered("Artist", 24));

  setDown(false);
  await userEvent.click(retry);
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48)));
});

test("Back to a section shows every row that was loaded, before the server answers", async () => {
  const { hold, router } = await openSection("/analytics/artists");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48)));

  jest.useFakeTimers();
  await act(() => router.navigate({ href: "/collection" }));
  screen.getByText("Page /collection");
  jest.advanceTimersByTime(KEPT_LONGER_THAN_DEFAULT_MS);
  hold();
  await act(async () => router.history.back());
  await act(async () => {});
  expect(shown()).toEqual(numbered("Artist", 48));
});

test("a row added elsewhere between two pages shows no row twice, then or after a sort", async () => {
  const { addFirst } = await openSection("/analytics/artists");
  addFirst(0);
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 47)));
  screen.getByText("61");

  await userEvent.click(screen.getByRole("button", { name: /^Sort by name/u }));
  await waitFor(() => expect(shown()).toEqual(numbered("Sorted", 24, 0)));
});

test("reaching the end while the section refreshes keeps the refresh", async () => {
  const { addFirst, hold, queryClient } = await openSection("/analytics/artists");
  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48)));

  addFirst(0);
  const answer = hold();
  void queryClient.invalidateQueries();
  await waitFor(() => expect(isDimmed()).toBe(true));
  await reachEnd();
  await answer();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", 48, 0)));

  await reachEnd();
  await waitFor(() => expect(shown()).toEqual(numbered("Artist", TOTAL + 1, 0)));
});
