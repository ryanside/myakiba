import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import { renderAppRoute, stubFetch } from "../../test/app-route";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

afterEach(() => {
  cleanup();
  queryClient.clear();
});

async function openFilters(url: string) {
  await renderAppRoute(
    url,
    [
      {
        path: "/collection",
        component: CollectionDataGrid,
        validateSearch: collectionSearchSchema,
      },
    ],
    queryClient,
  );
  await userEvent
    .setup({ delay: null })
    .click(await screen.findByRole("button", { name: "Filters" }));
  return screen.findByRole("dialog");
}

const EMPTY_PAGE = {
  items: [],
  totalCount: 0,
  totalValue: 0,
  paidItemCount: 0,
  totalItemsThisMonth: 0,
};

test("after a reload the Filters dialog names the entries it filters by, never their ids", async () => {
  stubFetch((request) =>
    Response.json(
      new URL(request.url).pathname.startsWith("/api/search/entries")
        ? { entries: [{ id: "entry-miku", name: "Hatsune Miku", category: "Characters" }] }
        : EMPTY_PAGE,
    ),
  );

  const dialog = await openFilters('/collection?entries=["entry-miku","entry-gone"]');

  expect(await within(dialog).findByText("Hatsune Miku")).toBeTruthy();
  expect(within(dialog).getByText("Unknown entry")).toBeTruthy();
  expect(within(dialog).queryByText(/entry-/u)).toBeNull();
});

test("when the names fail to load, an entry is not called unknown", async () => {
  stubFetch((request) =>
    new URL(request.url).pathname.startsWith("/api/search/entries")
      ? new Response("Failed to load entry names", { status: 500 })
      : Response.json(EMPTY_PAGE),
  );

  const dialog = await openFilters('/collection?entries=["entry-miku"]');

  expect(await within(dialog).findByText("Name unavailable")).toBeTruthy();
  expect(within(dialog).queryByText(/Unknown entry|entry-/u)).toBeNull();
});
