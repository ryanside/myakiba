import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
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
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { movedToTrash } from "../../../test/deleted";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

const ListPage = Route.options.component as RouteComponent;
const RealIntersectionObserver = globalThis.IntersectionObserver;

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

function fakeServer(names: readonly string[]) {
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
      removed = new Set(memberIds);
      return Response.json(movedToTrash(memberIds.length, "Grails"));
    }
    if (url.pathname === "/api/trash/restore") {
      removed = new Set();
      return Response.json(ALL_BACK);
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
    answerDelete: async (outcome: "saved" | "failed") => {
      await waitFor(() => expect(deletes.length).toBeGreaterThan(0));
      await act(async () => {
        deletes.at(-1)?.answer(outcome === "saved");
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
  await renderAppRoute(
    "/lists_/list-1",
    [{ path: "/lists_/$listId", component: Page, validateSearch: z.object({}) }],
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
});
