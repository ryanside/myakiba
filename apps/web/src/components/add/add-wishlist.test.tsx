import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import { WishlistItemGrid } from "@/components/wishlist/wishlist-item-grid";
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

const wishlistPage = () => (
  <WishlistItemGrid
    items={[
      {
        id: "wishlist-1",
        itemId: MIKU,
        itemExternalId: 1000,
        title: "Hatsune Miku",
        image: null,
        category: "Prepainted",
        position: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        latestRelease: null,
      },
    ]}
    releaseStatus="all"
    viewMode="grid"
    currency="USD"
    dateFormat="MM/DD/YYYY"
    totalCount={1}
    isPending={false}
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

test.each([
  ["Add to Order", "Create order with 1", "Created order", "order"],
  ["Add to Collection", "Add 1 to collection", "Added 1 to your collection", "collection"],
] as const)(
  "a Wishlist tile's %s saves nothing itself, and after the save the toast takes the Item off",
  async (action, commit, saved, kind) => {
    server.pages.set("/wishlist", wishlistPage);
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

    await user.click(notifications().getByRole("button", { name: "Remove from Wishlist" }));
    await notifications().findByText("1 item is no longer on your Wishlist");
    expect(server.unwished).toEqual([MIKU]);
    await waitFor(() => expect(notifications().queryByText(saved)).toBeNull());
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
