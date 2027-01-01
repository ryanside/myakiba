import { beforeEach, expect, jest, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import { WishlistItemGrid } from "@/components/wishlist/wishlist-item-grid";
import { useWishlistItemsQuery } from "@/hooks/use-wishlist";
import {
  item,
  loadExtension,
  openAddPage,
  resetServer,
  seedDraft,
  seedItems,
  server,
  draft,
} from "../../../test/add-app";
import { runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

const MIKU = "miku00000001";
const REM = "rem000000002";
const LUKA = "luka00000003";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  seedItems(
    item(MIKU, { title: "Hatsune Miku", wishlisted: true }),
    item(REM, { title: "Rem", wishlisted: true }),
    item(LUKA, { title: "Megurine Luka" }),
  );
});

const notifications = () => within(screen.getByRole("region", { name: /Notifications/u }));

function WishlistPage() {
  const query = useWishlistItemsQuery("all");
  return (
    <WishlistItemGrid
      items={query.data?.pages.flatMap((page) => page.items) ?? []}
      releaseStatus="all"
      viewMode="grid"
      currency="USD"
      dateFormat="MM/DD/YYYY"
      totalCount={query.data?.pages[0]?.totalCount ?? 0}
      isPending={query.isPending}
      isSaving={false}
      sortingDisabled={false}
      removingItemId={undefined}
      hasNextPage={false}
      isFetchingNextPage={false}
      onLoadMore={async () => ({ isError: false })}
      onRemove={async () => Result.ok()}
      onMove={async () => Result.ok()}
    />
  );
}

test.each([
  ["Add to Order", "Create order with 1", "Created order", "order"],
  ["Add to Collection", "Add 1 to collection", "Added 1 to your collection", "collection"],
] as const)(
  "a Wishlist tile's %s saves nothing itself, and the save leaves the Item on the Wishlist",
  async (action, commit, saved, kind) => {
    server.pages.set("/wishlist", () => <WishlistPage />);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const router = openAddPage("/wishlist");

    await user.click(await screen.findByRole("button", { name: "Actions for Hatsune Miku" }));
    await user.click(await screen.findByRole("menuitem", { name: action }));
    await screen.findByRole("checkbox", { name: "Select Hatsune Miku" });
    expect(server.commits).toEqual([]);

    await user.click(await screen.findByRole("button", { name: commit }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/wishlist"));
    await notifications().findByText(saved);
    expect(server.commits.map(({ ownership }) => ownership.kind)).toEqual([kind]);
    expect(
      notifications()
        .getAllByRole("button")
        .map(({ textContent }) => textContent),
    ).toEqual(["View", ""]);

    await screen.findByRole("button", { name: "Actions for Hatsune Miku" });
    expect(server.unwished).toEqual([]);
  },
);

test("a link's Item is selected, even when the kept page holds it unselected", async () => {
  seedDraft([
    { itemId: MIKU, overrides: { price: "80.00" }, selected: false },
    { itemId: LUKA, overrides: {}, selected: false },
  ]);
  openAddPage(`/add?item=${MIKU}&to=order-new`);

  const miku = await screen.findByRole("checkbox", { name: "Select Hatsune Miku" });
  expect(miku.getAttribute("aria-checked")).toBe("true");
  expect(
    screen.getByRole("checkbox", { name: "Select Megurine Luka" }).getAttribute("aria-checked"),
  ).toBe("false");
  expect(await screen.findByRole("button", { name: "Create order with 1" })).toBeDefined();
});

test("no control in an Add row takes its Item off the Wishlist", async () => {
  draft(MIKU);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await screen.findByRole("group", { name: "Details for Hatsune Miku" });

  const rows = within(screen.getByRole("table"));
  expect(rows.getByRole("checkbox", { name: "Select Hatsune Miku" })).toBeDefined();
  for (const role of ["button", "checkbox", "switch", "link"]) {
    expect(rows.queryByRole(role, { name: /wishlist/iu })).toBeNull();
  }
});
