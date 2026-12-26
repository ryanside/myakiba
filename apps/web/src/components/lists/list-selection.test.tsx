import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  act,
  cleanup,
  configure,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { RouteComponent } from "@tanstack/react-router";
import * as z from "zod";
import { createQueryClient } from "@/data/client";
import { useResetServerData } from "@/data/resources/session";
import { Route as ListsRoute } from "@/routes/(app)/lists";
import { Route as ListRoute } from "@/routes/(app)/lists_.$listId";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { movedToTrash } from "../../../test/deleted";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { ready: Promise.resolve() },
});

let queryClient: QueryClient | undefined;

afterEach(() => {
  cleanup();
  queryClient?.clear();
});

type Place = {
  readonly place: string;
  readonly url: string;
  readonly component: RouteComponent;
  readonly path: `/${string}`;
  readonly action: string;
  readonly row: (id: string) => object;
};

const PLACES: readonly Place[] = [
  {
    place: "the Lists page",
    url: "/lists",
    component: ListsRoute.options.component as RouteComponent,
    path: "/lists",
    action: "Delete",
    row: (id: string) => ({ id, title: id, description: "", images: [], position: 0 }),
  },
  {
    place: "a List's page",
    url: "/lists_/list-1",
    component: ListRoute.options.component as RouteComponent,
    path: "/lists_/$listId",
    action: "Remove from List",
    row: (id: string) => ({
      id,
      type: "item",
      targetId: id,
      itemExternalId: null,
      title: id,
      image: null,
    }),
  },
];

async function open({ url, path, component, row, action }: Place) {
  const server = { held: ["Alpha", "Bravo", "Charlie"], totalCount: 3, isDown: false, reads: 0 };
  const deletes: { readonly ids: readonly string[]; readonly answer: () => void }[] = [];
  stubFetch(async (request) => {
    const { pathname } = new URL(request.url);
    if (request.method === "DELETE") {
      const body: { listIds?: string[]; memberIds?: string[] } = await request.json();
      const ids = body.listIds ?? body.memberIds ?? [];
      const { promise, resolve } = Promise.withResolvers<null>();
      deletes.push({ ids, answer: () => resolve(null) });
      await promise;
      if (server.isDown) return new Response("Bad gateway", { status: 502 });
      if (!ids.every((id) => server.held.includes(id)))
        return new Response("Selection not found", { status: 404 });
      server.held = server.held.filter((id) => !ids.includes(id));
      return Response.json(movedToTrash(ids.length));
    }
    server.reads += 1;
    if (pathname === "/api/lists/list-1")
      return Response.json({ id: "list-1", title: "Grails", description: "" });
    return Response.json({
      items: server.held.map(row),
      totalCount: server.totalCount,
      limit: 24,
      offset: 0,
    });
  });
  const client = createQueryClient();
  queryClient = client;
  const { goTo } = await renderAppRoute(
    url,
    [
      { path, component, validateSearch: z.object({}) },
      { path: "/elsewhere", component: () => "Elsewhere", validateSearch: undefined },
    ],
    client,
  );
  await screen.findByRole("checkbox", { name: "Select Alpha" });
  const user = userEvent.setup({ delay: null });
  return {
    server,
    deletes,
    tick: async (...titles: readonly string[]) => {
      for (const title of titles)
        await user.click(screen.getByRole("checkbox", { name: `Select ${title}` }));
    },
    deleteTicked: () => user.click(within(screen.getByRole("toolbar")).getByText(action)),
    leave: async () => {
      act(() => goTo("/elsewhere"));
      await screen.findByText("Elsewhere");
    },
    changeAccount: async () => {
      const reset = renderHook(useResetServerData, {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      });
      await act(() => reset.result.current());
    },
    returnToTab: () => act(() => client.refetchQueries({ type: "active" })),
  };
}

const ticked = () =>
  screen
    .queryAllByRole("checkbox", { name: /^Deselect / })
    .map((box) => box.getAttribute("aria-label")?.slice("Deselect ".length));

describe.each(PLACES)("ticks on $place", (place) => {
  test("a row ticked while a bulk delete runs stays ticked when it finishes", async () => {
    const page = await open(place);
    await page.tick("Alpha");
    await page.deleteTicked();
    await waitFor(() => expect(page.deletes.map(({ ids }) => ids)).toEqual([["Alpha"]]));
    await page.tick("Bravo");

    await act(async () => page.deletes[0]?.answer());
    await waitFor(() => expect(screen.queryAllByText("Alpha").length).toBe(0));
    await waitFor(() => expect(queryClient?.isMutating()).toBe(0));
    expect(ticked()).toEqual(["Bravo"]);
    expect(screen.getByRole("toolbar").textContent).toContain("1");
  });

  test("a ticked row that another tab deleted leaves the selection, so the rest can be deleted", async () => {
    const page = await open(place);
    await page.tick("Alpha", "Bravo");
    page.server.held = ["Bravo", "Charlie"];
    page.server.totalCount = 2;
    await page.returnToTab();

    await waitFor(() => expect(ticked()).toEqual(["Bravo"]));
    await page.deleteTicked();
    await waitFor(() => expect(page.deletes.map(({ ids }) => ids)).toEqual([["Bravo"]]));
  });

  test("a delete refused because another tab deleted a ticked row can be tried again for the rest", async () => {
    const page = await open(place);
    await page.tick("Alpha", "Bravo");
    page.server.held = ["Bravo", "Charlie"];
    page.server.totalCount = 2;
    await page.deleteTicked();
    await waitFor(() => expect(page.deletes).toHaveLength(1));
    await act(async () => page.deletes[0]?.answer());

    await waitFor(() => expect(ticked()).toEqual(["Bravo"]));
    await page.deleteTicked();
    await waitFor(() => expect(page.deletes.at(-1)?.ids).toEqual(["Bravo"]));
  });

  test.each(["changeAccount", "leave"] as const)(
    "a delete that fails after %s reads nothing again",
    async (move) => {
      const page = await open(place);
      await page.tick("Alpha");
      await page.deleteTicked();
      await waitFor(() => expect(page.deletes).toHaveLength(1));
      await page[move]();
      const before = page.server.reads;
      page.server.isDown = true;

      await act(async () => {
        page.deletes[0]?.answer();
        await Bun.sleep(50);
      });

      expect(page.server.reads - before).toBe(0);
    },
  );

  test("a delete that fails keeps its ticks", async () => {
    const page = await open(place);
    await page.tick("Alpha", "Bravo");
    await page.deleteTicked();
    await waitFor(() => expect(page.deletes).toHaveLength(1));
    page.server.isDown = true;
    await act(async () => page.deletes[0]?.answer());

    await waitFor(() => expect(queryClient?.isMutating() || queryClient?.isFetching()).toBe(0));
    expect(ticked()).toEqual(["Alpha", "Bravo"]);
  });

  test("a ticked row that may be on a page not loaded yet stays ticked", async () => {
    const page = await open(place);
    await page.tick("Alpha", "Bravo");
    page.server.held = ["Bravo", "Charlie"];
    page.server.totalCount = 30;
    await page.returnToTab();
    await waitFor(() => expect(screen.queryAllByText("Alpha").length).toBe(0));

    await page.deleteTicked();
    await waitFor(() => expect(page.deletes.map(({ ids }) => ids)).toEqual([["Alpha", "Bravo"]]));
  });
});
