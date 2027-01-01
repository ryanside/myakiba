import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import type { ReactNode } from "react";
import type { ApiRejected } from "@/lib/errors/api-rejected";

type Refreshed = Result<
  {
    readonly saved: "refreshed" | "unchanged";
    readonly picture: "absent" | "over_quota";
    readonly selections: { readonly moved: number; readonly cleared: number };
  },
  ApiRejected
>;
const viewItem = {
  link: expect.objectContaining({
    props: {
      destination: { to: "/item/$externalId", params: { externalId: 98_777 } },
      label: "View item",
    },
  }),
};
const kept = { moved: 0, cleared: 0 };
const refreshed = async (): Promise<Refreshed> =>
  Result.ok({ saved: "refreshed", picture: "absent", selections: kept });
let refresh = refreshed;
const realRefresh = await import("@/data/item-refresh");
await mock.module("@/data/item-refresh", () => ({
  ...realRefresh,
  refreshItemWithExtension: () => refresh(),
}));

const { toast } = await import("@/components/ui/toast");
const toastAdd = spyOn(toast, "add");
const { useResourceMutation } = await import("../client");
const itemResource = await import("./item");

afterEach(() => {
  toastAdd.mockClear();
  refresh = refreshed;
});

function renderRefresh(queryClient: QueryClient) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useResourceMutation(itemResource.refreshItemCommand), { wrapper });
}

test("an Item Refresh refetches the item, its releases and every page that shows it", async () => {
  const queryClient = new QueryClient();
  const shown = [
    ["item", 98_777],
    ["itemReleases", "item-1"],
    ["collection", { search: "" }],
    ["order", "od-1"],
    ["orders", { offset: 0 }],
    ["calendar", "2026-10"],
    ["releaseCalendar", "2026-10"],
    ["dashboard", "overview", "date"],
    ["dashboard", "monthly", 10, 2026, "date"],
    ["analytics"],
    ["app-command", "search", "miku"],
    ["item-database-items", { search: "miku" }],
    ["entries", "miku"],
    ["wishlist", "items", { releaseStatus: "all" }],
    ["lists", "overview"],
    ["expenses", "filter-options"],
  ];
  for (const key of shown) queryClient.setQueryData(key, {});
  const { result } = renderRefresh(queryClient);

  await act(async () => {
    await result.current.run(98_777);
  });

  expect(shown.filter((key) => !queryClient.getQueryState(key)?.isInvalidated)).toEqual([]);
  expect(toastAdd).toHaveBeenCalledWith({ type: "success", title: "Item details refreshed" });
});

test.each(["refreshed", "unchanged"] as const)(
  "an Item Refresh %s over the picture quota says the picture was not saved",
  async (saved) => {
    refresh = async () => Result.ok({ saved, picture: "over_quota", selections: kept });
    const { result } = renderRefresh(new QueryClient());

    await act(async () => {
      await result.current.run(98_777);
    });

    expect(toastAdd.mock.calls).toEqual([
      [
        {
          type: "warning",
          title: "New picture not saved",
          description: "Your 2 GB of picture storage is full.",
        },
      ],
    ]);
  },
);

test("an Item Refresh that moved release choices shows only that it refreshed", async () => {
  refresh = async () =>
    Result.ok({ saved: "refreshed", picture: "absent", selections: { moved: 2, cleared: 0 } });
  const { result } = renderRefresh(new QueryClient());

  await act(async () => {
    await result.current.run(98_777);
  });

  expect(toastAdd.mock.calls).toEqual([[{ type: "success", title: "Item details refreshed" }]]);
});

test.each([
  [1, "Release date cleared on 1 item in your collection. Edit it to select a release."],
  [2, "Release date cleared on 2 items in your collection. Edit them to select a release."],
])(
  "an Item Refresh that cleared the release on %i items says to select a release again",
  async (cleared, description) => {
    refresh = async () =>
      Result.ok({ saved: "refreshed", picture: "absent", selections: { moved: 1, cleared } });
    const { result } = renderRefresh(new QueryClient());

    await act(async () => {
      await result.current.run(98_777);
    });

    expect(toastAdd.mock.calls).toEqual([
      [{ type: "warning", title: "Item details refreshed", description, data: viewItem }],
    ]);
  },
);

test("an Item Refresh over the picture quota that cleared a release choice says both", async () => {
  refresh = async () =>
    Result.ok({ saved: "refreshed", picture: "over_quota", selections: { moved: 0, cleared: 1 } });
  const { result } = renderRefresh(new QueryClient());

  await act(async () => {
    await result.current.run(98_777);
  });

  expect(toastAdd.mock.calls).toEqual([
    [
      {
        type: "warning",
        title: "New picture not saved",
        description:
          "Your 2 GB of picture storage is full.\nRelease date cleared on 1 item in your collection. Edit it to select a release.",
        data: viewItem,
      },
    ],
  ]);
});
