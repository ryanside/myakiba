import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import { WishlistItemGrid } from "@/components/wishlist/wishlist-item-grid";
import { WishlistToggleButton } from "@/components/wishlist/wishlist-toggle-button";
import { useRead } from "@/data/client";
import { items } from "@/data/resources/item";
import { useWishlistItemsQuery } from "@/hooks/use-wishlist";
import {
  item,
  loadExtension,
  openAddPage,
  refused,
  resetServer,
  seedDraft,
  seedItems,
  server,
} from "../../../test/add-app";

configure({ asyncUtilTimeout: 3000 });
setDefaultTimeout(30_000);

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
afterEach(cleanup);

const draft = (...itemIds: readonly string[]) =>
  seedDraft(itemIds.map((itemId) => ({ itemId, overrides: {}, selected: true })));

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
      onLoadMore={async () => ({ isFetchNextPageError: false })}
      onRemove={async () => Result.ok()}
      onMove={async () => Result.ok()}
    />
  );
}

/** The star as the Item page shows it, from the Item page's own read. */
function ItemPageStar() {
  const { data } = useRead(items.detail, 1000);
  return data ? (
    <WishlistToggleButton itemId={MIKU} itemExternalId={1000} isWishlisted={data.isWishlisted} />
  ) : null;
}

test.each([
  ["Add to Order", "Create order with 1", "Created order", "order"],
  ["Add to Collection", "Add 1 to collection", "Added 1 to your collection", "collection"],
] as const)(
  "a Wishlist tile's %s saves nothing itself, and after the save the toast takes the Item off",
  async (action, commit, saved, kind) => {
    server.pages.set("/wishlist", () => <WishlistPage />);
    const user = userEvent.setup();
    const router = openAddPage("/wishlist");

    await user.click(await screen.findByRole("button", { name: "Actions for Hatsune Miku" }));
    await user.click(await screen.findByRole("menuitem", { name: action }));
    await screen.findByRole("checkbox", { name: "Select Hatsune Miku" });
    expect(server.commits).toEqual([]);

    await user.click(await screen.findByRole("button", { name: commit }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/wishlist"));
    await notifications().findByText(saved);
    expect(server.commits.map(({ ownership }) => ownership.kind)).toEqual([kind]);
    expect(server.unwished).toEqual([]);
    await screen.findByRole("button", { name: "Actions for Hatsune Miku" });

    await user.click(notifications().getByRole("button", { name: "Remove from Wishlist" }));
    await notifications().findByText("1 item is no longer on your Wishlist");
    expect(server.unwished).toEqual([MIKU]);
    await waitFor(() => expect(notifications().queryByText(saved)).toBeNull());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Actions for Hatsune Miku" })).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "Actions for Rem" })).toBeDefined();
  },
);

test("after another copy is saved from an Item page, the toast's removal turns its star off", async () => {
  server.pages.set("/item/$externalId", () => <ItemPageStar />);
  const user = userEvent.setup();
  openAddPage(`/add?item=${MIKU}&to=collection&returnTo=%2Fitem%2F1000`);
  await user.click(await screen.findByRole("button", { name: "Add 1 to collection" }));
  await screen.findByRole("button", { name: "Remove from Wishlist", pressed: true });

  await user.click(await notifications().findByRole("button", { name: "Remove from Wishlist" }));
  await screen.findByRole("button", { name: "Add to Wishlist", pressed: false });
});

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

test("of several saved Items, only those on the Wishlist come off it, and View list stays", async () => {
  draft(MIKU, LUKA, REM);
  server.lists.push({ id: "shelf0000001", title: "Display shelf" });
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await screen.findByRole("checkbox", { name: "Select Rem" });
  await user.click(screen.getByRole("button", { name: "Lists" }));
  await user.click(await screen.findByRole("checkbox", { name: "Display shelf" }));
  await user.keyboard("{Escape}");
  await user.click(await screen.findByRole("button", { name: "Add 3 to collection" }));

  const remove = await notifications().findByRole("button", { name: "Remove 2 from Wishlist" });
  const viewList = notifications().getByRole("button", { name: "View list" });
  expect(remove.compareDocumentPosition(viewList)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  await user.click(remove);
  await notifications().findByText("2 items are no longer on your Wishlist");
  expect(server.unwished.toSorted()).toEqual([MIKU, REM].toSorted());
});

test("a removal that fails for one Item says so, and counts the one that came off", async () => {
  server.unwishAnswer = (itemId) =>
    itemId === REM ? refused(500, "down") : { data: { removedCount: 1 }, error: null };
  draft(MIKU, REM);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Add 2 to collection" }));
  await user.click(await notifications().findByRole("button", { name: "Remove 2 from Wishlist" }));

  await notifications().findByText("Failed to remove from Wishlist");
  await notifications().findByText("1 item is no longer on your Wishlist");
});

test("when every removal fails, only the failure shows", async () => {
  server.unwishAnswer = () => refused(500, "down");
  draft(MIKU, REM);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Add 2 to collection" }));
  await user.click(await notifications().findByRole("button", { name: "Remove 2 from Wishlist" }));

  await notifications().findByText("Failed to remove from Wishlist");
  expect(server.unwished).toHaveLength(2);
  // A wrong success toast would follow the last failure, so give it time to show.
  await act(() => Bun.sleep(100));
  expect(notifications().queryByText(/no longer on your Wishlist/u)).toBeNull();
});

test("an Item another tab already took off is never said to be removed now", async () => {
  server.unwishAnswer = () => ({ data: { removedCount: 0 }, error: null });
  draft(MIKU);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Add 1 to collection" }));
  await user.click(await notifications().findByRole("button", { name: "Remove from Wishlist" }));

  await notifications().findByText("1 item is no longer on your Wishlist");
  expect(notifications().queryByText(/^Removed/u)).toBeNull();
});

test("a save that also chooses the Wishlist offers no removal", async () => {
  draft(MIKU);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await screen.findByRole("checkbox", { name: "Select Hatsune Miku" });
  await user.click(screen.getByRole("checkbox", { name: "Wishlist" }));
  await user.click(await screen.findByRole("button", { name: "Add 1 to collection" }));

  await notifications().findByText("Added 1 to your collection");
  expect(notifications().queryByRole("button", { name: /Remove/u })).toBeNull();
});

test("no control in an Add row takes its Item off the Wishlist", async () => {
  draft(MIKU);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await screen.findByRole("group", { name: "Details for Hatsune Miku" });

  const rows = within(screen.getByRole("table"));
  expect(rows.getByRole("checkbox", { name: "Select Hatsune Miku" })).toBeDefined();
  for (const role of ["button", "checkbox", "switch", "link"]) {
    expect(rows.queryByRole(role, { name: /wishlist/iu })).toBeNull();
  }
});
