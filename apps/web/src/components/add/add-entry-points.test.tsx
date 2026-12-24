import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderInApp, resetServer } from "../../../test/add-app";
import type { ItemCollectionEntry, ItemDetail } from "@/components/item/types";

const { AppCommand } = await import("@/components/command/app-command");
const { ItemCollection } = await import("@/components/item/item-collection");
const { ItemNotFound } = await import("@/components/item/item-not-found");
const { AddLink } = await import("./add-link");

beforeEach(resetServer);
afterEach(cleanup);

const pending = async () => ({ isOk: () => true }) as never;

test("the missing item page links to the Add page with the MFC hint", async () => {
  renderInApp(<ItemNotFound externalId={98_777} />);
  const link = await screen.findByRole("link", { name: "Add this item" });
  expect(link.getAttribute("href")).toBe("/add?mfc=98777&returnTo=%2Fadd");
});

const itemCollection = (collectionItems: readonly ItemCollectionEntry[]) =>
  renderInApp(
    <ItemCollection
      item={
        {
          id: "itemalpha0001",
          title: "Alpha",
          releases: [] as ItemDetail["releases"],
        } as ItemDetail
      }
      externalId={98_777}
      collectionItems={collectionItems}
      ordersList={[]}
      isPending={false}
      isError={false}
      error={null}
      onEditCollectionItem={pending}
      onDeleteCollectionItems={pending}
      onMoveToExistingOrder={pending}
      onMoveToNewOrder={pending}
      isCollectionOrderPending={() => false}
      isDeletingCollectionItems={false}
    />,
  );

test("an item page offers the Add page with that Item as a row, preset from context", async () => {
  itemCollection([]);
  const collection = await screen.findByRole("link", { name: "Add to collection" });
  expect(collection.getAttribute("href")).toBe(
    "/add?item=itemalpha0001&to=collection&returnTo=%2Fadd",
  );
  expect(screen.getByRole("link", { name: "Add to an order" }).getAttribute("href")).toBe(
    "/add?item=itemalpha0001&to=order-new&returnTo=%2Fadd",
  );
  expect(screen.queryByRole("link", { name: "Add another copy" })).toBeNull();
});

test("an item page with a copy adds another, and leaves its destination to the Add page", async () => {
  itemCollection([
    {
      id: "copyalpha0001",
      itemId: "itemalpha0001",
      orderId: null,
      status: "Owned",
      count: 1,
      releaseId: null,
      score: "0.0",
      price: 0,
      shop: "",
      orderDate: null,
      paymentDate: null,
      shippingDate: null,
      collectionDate: null,
      shippingMethod: "n/a",
      tags: [],
      condition: "New",
      notes: "",
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    },
  ]);
  const another = await screen.findByRole("link", { name: "Add another copy" });
  expect(another.getAttribute("href")).toBe("/add?item=itemalpha0001&returnTo=%2Fadd");
  await userEvent.setup().hover(another);
  await screen.findByText("A separate Collection Item, with its own price and dates");
  expect(screen.queryByRole("link", { name: "Add to collection" })).toBeNull();
});

test.each([
  [{ to: "collection" }, "/add?to=collection&returnTo=%2Fadd"],
  [{ to: "order-new" }, "/add?to=order-new&returnTo=%2Fadd"],
  [{ to: "order:orderid12345" }, "/add?to=order%3Aorderid12345&returnTo=%2Fadd"],
  [{ to: "wishlist" }, "/add?to=wishlist&returnTo=%2Fadd"],
  [{ to: "none" }, "/add?to=none&returnTo=%2Fadd"],
  [undefined, "/add?returnTo=%2Fadd"],
])("a page's Add link with %j goes to %s", async (search, href) => {
  renderInApp(<AddLink search={search} />);
  const link = await screen.findByRole("link", { name: "Add" });
  expect(link.getAttribute("href")).toBe(href);
});

test("the command palette's Add items opens the Add page", async () => {
  const user = userEvent.setup();
  const router = renderInApp(<AppCommand />);
  await user.click(await screen.findByRole("button", { name: "Search" }));

  await user.click(await screen.findByRole("option", { name: /^Add items/u }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/add"));
});

test("a toolbar Add link takes its name from its own word, not an aria-label", async () => {
  renderInApp(<AddLink />);
  const link = await screen.findByRole("link", { name: "Add" });
  expect(link.getAttribute("aria-label")).toBeNull();
  expect(link.textContent).toBe("Add");
});
