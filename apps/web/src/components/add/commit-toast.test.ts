import { describe, expect, test } from "bun:test";
import { DEFAULT_ORDER_FIELDS, DEFAULT_SHARED } from "./commit-input";
import { commitToastDescription, commitToastTitle, commitView } from "./commit-toast";
import type { CommitOutcome } from "./commit-toast";

const committed = (count: number, ownedIds = true) =>
  Array.from({ length: count }, (_, index) => ({
    itemId: `item-${index}`,
    externalId: 100 + index,
    title: `Title ${index}`,
    image: null,
    collectionId: ownedIds ? `collection-${index}` : null,
  }));

const outcome = (overrides: Partial<CommitOutcome> & Pick<CommitOutcome, "ownership">) => ({
  orderTitle: null,
  wishlist: false,
  lists: [],
  answer: { committed: committed(2), orderId: null, wishlistAdded: 0, listIds: [] },
  ...overrides,
});

const OWNED = { kind: "collection", shared: DEFAULT_SHARED } as const;
const LIST = { id: "list-1", title: "Display shelf" };
const NOT_OWNED = { kind: "none" } as const;

describe("View", () => {
  test("Collection Items open the Collection filtered to them", () => {
    expect(commitView(outcome({ ownership: OWNED }))).toEqual({
      to: "/collection",
      search: { ids: ["collection-0", "collection-1"] },
    });
  });

  test("a custom Item opens its own page", () => {
    const answer = {
      committed: committed(1).map((row) => ({ ...row, itemId: "custom-1", externalId: null })),
      orderId: null,
      wishlistAdded: 0,
      listIds: [],
    };
    expect(commitView(outcome({ ownership: NOT_OWNED, answer }))).toEqual({
      to: "/item/custom/$id",
      params: { id: "custom-1" },
    });
  });

  test("an Order opens that Order", () => {
    const ownership = {
      kind: "order",
      order: { kind: "new", fields: DEFAULT_ORDER_FIELDS },
    } as const;
    const answer = { committed: committed(2), orderId: "order-1", wishlistAdded: 0, listIds: [] };
    expect(commitView(outcome({ ownership, answer }))).toEqual({
      to: "/orders/$id",
      params: { id: "order-1" },
    });
  });

  test("Not owned opens the Wishlist, else the List, else the Item or the Item Database", () => {
    expect(commitView(outcome({ ownership: NOT_OWNED, wishlist: true }))).toEqual({
      to: "/wishlist",
    });
    expect(commitView(outcome({ ownership: NOT_OWNED, lists: [LIST] }))).toEqual({
      to: "/lists/$listId",
      params: { listId: "list-1" },
    });
    expect(
      commitView(outcome({ ownership: NOT_OWNED, lists: [LIST, { id: "l2", title: "B" }] })),
    ).toEqual({ to: "/lists" });
    expect(commitView(outcome({ ownership: NOT_OWNED }))).toEqual({ to: "/items" });
    expect(
      commitView(
        outcome({
          ownership: NOT_OWNED,
          answer: { committed: committed(1), orderId: null, wishlistAdded: 0, listIds: [] },
        }),
      ),
    ).toEqual({ to: "/item/$externalId", params: { externalId: 100 } });
  });
});

const NEW_ORDER = { kind: "order", order: { kind: "new", fields: DEFAULT_ORDER_FIELDS } } as const;
const EXISTING_ORDER = { kind: "order", order: { kind: "existing", order: null } } as const;
const LISTS = [LIST, { id: "list-2", title: "Grails" }];

test.each([
  ["Not owned, no List", { ownership: NOT_OWNED }, undefined],
  ["Not owned, a List", { ownership: NOT_OWNED, lists: [LIST] }, "Display shelf"],
  ["Not owned, two Lists", { ownership: NOT_OWNED, lists: LISTS }, undefined],
  ["the Wishlist", { ownership: NOT_OWNED, wishlist: true }, undefined],
  [
    "the Wishlist and a List",
    { ownership: NOT_OWNED, wishlist: true, lists: [LIST] },
    "Also in “Display shelf”",
  ],
  ["the Collection", { ownership: OWNED }, undefined],
  ["the Collection and a List", { ownership: OWNED, lists: [LIST] }, "Also in “Display shelf”"],
  ["the Collection and two Lists", { ownership: OWNED, lists: LISTS }, "Also in 2 Lists"],
  [
    "the Collection, the Wishlist and a List",
    { ownership: OWNED, wishlist: true, lists: [LIST] },
    "Also on Wishlist, 1 List",
  ],
  [
    "the Collection, the Wishlist and two Lists",
    { ownership: OWNED, wishlist: true, lists: LISTS },
    "Also on Wishlist, 2 Lists",
  ],
  [
    "an Order and the Wishlist",
    { ownership: NEW_ORDER, orderTitle: "Spring", wishlist: true },
    "Spring\nAlso on Wishlist",
  ],
])("the description of an add to %s says where else the rows went", (_where, overrides, text) => {
  expect(commitToastDescription(outcome(overrides))).toBe(text);
});

test.each([
  [{ ownership: OWNED }, "Added to Collection", "Added 2 to Collection"],
  [{ ownership: NEW_ORDER }, "Order created", "Order created"],
  [{ ownership: EXISTING_ORDER }, "Added to Order", "Added 2 to Order"],
  [
    { ownership: NOT_OWNED, wishlist: true, lists: [LIST] },
    "Added to Wishlist",
    "Added 2 to Wishlist",
  ],
  [{ ownership: NOT_OWNED, lists: [LIST] }, "Added to List", "Added 2 to List"],
  [{ ownership: NOT_OWNED, lists: LISTS }, "Added to 2 Lists", "Added 2 to 2 Lists"],
  [{ ownership: NOT_OWNED }, "Kept in Item Database", "Kept 2 in Item Database"],
])("the title says what happened to one item and to two: %#", (overrides, one, two) => {
  const answerFor = (count: number) => ({
    committed: committed(count),
    orderId: null,
    wishlistAdded: 0,
    listIds: [],
  });
  expect(commitToastTitle(outcome({ ...overrides, answer: answerFor(1) }))).toBe(one);
  expect(commitToastTitle(outcome({ ...overrides, answer: answerFor(2) }))).toBe(two);
});
