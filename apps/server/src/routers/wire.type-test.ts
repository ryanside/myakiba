import type { ElysiaCustomStatusResponse } from "elysia";
import type { Op, serve } from "@/domain/kernel";
import type { Add } from "@/routers/add/module";
import type { Analytics } from "@/routers/analytics/module";
import type { Calendar } from "@/routers/calendar/module";
import type { Collection } from "@/routers/collection/module";
import type { Dashboard } from "@/routers/dashboard/module";
import type { Expenses } from "@/routers/expenses/module";
import type { Items } from "@/routers/item/module";
import type { Lists } from "@/routers/lists/module";
import type { MfcItems } from "@/routers/mfc-items/module";
import type { Orders } from "@/routers/orders/module";
import type { Search } from "@/routers/search/module";
import type { Settings } from "@/routers/settings/module";
import type { Trash } from "@/routers/trash/module";
import type { Vocabulary } from "@/routers/vocabulary/module";
import type { Wishlist } from "@/routers/wishlist/module";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type Text<A> = A extends string
  ? A
  : A extends ElysiaCustomStatusResponse<infer Code extends number, infer Message extends string>
    ? `${Code} ${Message}`
    : never;
type Wire<Module> = {
  [Name in keyof Module]: Module[Name] extends Op<infer I, infer T, infer F, infer M>
    ? Text<Awaited<ReturnType<typeof serve<I, T, F, M>>>>
    : never;
};

type RefusedPage =
  | "400 MyFigureCollection did not show this item"
  | "400 MyFigureCollection showed a security check instead of the item"
  | "400 The item page has no category"
  | "400 The item page has no title"
  | "400 The page is for a different item"
  | "400 The page is larger than any MyFigureCollection item page"
  | "400 The page is not a MyFigureCollection item page"
  | "400 This item category is not supported"
  | "400 Turn off SFW mode in your MyFigureCollection menu to save this NSFW item";

void (true satisfies Equal<
  Wire<typeof Add>,
  {
    items: "500 Failed to load the items to add";
    commit:
      | "404 A chosen release is not a release of its item"
      | "404 List or selection not found"
      | "404 Order not found"
      | "404 Some items are no longer in the item database"
      | "409 This was already saved with different choices"
      | "409 That would put more than 50,000 entries in your Lists. Remove some, then try again."
      | "500 Failed to add the items";
  }
>);

void (true satisfies Equal<
  Wire<typeof Analytics>,
  {
    overview: "500 Failed to get analytics";
    section: "500 Failed to get analytics section";
    sectionItems: "500 Failed to get analytics section items";
    sectionRelationships:
      | "400 Related section must differ from source section"
      | "500 Failed to get analytics section relationships";
  }
>);

void (true satisfies Equal<
  Wire<typeof Calendar>,
  {
    items: "500 Failed to get calendar items";
    orders: "500 Failed to get calendar orders";
    money: "500 Failed to get the month's costs";
    wishlist: "500 Failed to get Wishlist releases";
  }
>);

void (true satisfies Equal<
  Wire<typeof Collection>,
  {
    ids: "500 Failed to get collection table";
    rows: "500 Failed to get collection table";
    update:
      | "404 A chosen release is not a release of its item"
      | "404 Collection item not found"
      | "409 Only an Order Item can be Ordered or Shipped"
      | "500 Failed to update collection item"
      | "Collection item saved";
    fill:
      | "404 Collection item(s) not found"
      | "409 A Collection Item can hold at most 100 tags"
      | "409 Only an Order Item can be Ordered or Shipped"
      | "500 Failed to fill collection items"
      | "Collection items filled successfully";
    move:
      | "404 Collection item(s) not found"
      | "500 Failed to move collection items"
      | "Collection items moved";
    removeMany: "404 Collection item(s) not found" | "500 Failed to delete collection item(s)";
  }
>);

void (true satisfies Equal<
  Wire<typeof Dashboard>,
  {
    overview: "500 Failed to get dashboard data";
    releaseCalendar: "500 Failed to get release calendar data";
    monthly: "500 Failed to get monthly dashboard data";
  }
>);

void (true satisfies Equal<
  Wire<typeof Expenses>,
  {
    filterOptions: "500 Failed to get expense filter options";
    collection: "500 Failed to get collection expenses";
    shops: "500 Failed to get expense shops";
    orders: "500 Failed to get order expenses";
    shipping: "500 Failed to get expenses shipping";
    shopExpansion: "500 Failed to get shop expansion";
  }
>);

void (true satisfies Equal<
  Wire<typeof Items>,
  {
    releases: "500 Failed to get item releases";
    get: "404 Item not found" | "500 Failed to get item";
    relatedOrders: "500 Failed to get item related orders";
    relatedCollection: "500 Failed to get item related collections";
    resync: "404 Item not found" | "500 Failed to request item refresh" | RefusedPage;
  }
>);

void (true satisfies Equal<
  Wire<typeof Lists>,
  {
    list: "500 Failed to get lists";
    create:
      | "409 This was already saved with different choices"
      | "409 You have reached the limit of 1,000 Lists. Delete one you no longer need, then try again."
      | "500 Failed to create list";
    move: "404 List not found" | "500 Failed to move lists" | "List order saved";
    targetOptions: "404 Selection not found" | "500 Failed to get List options";
    addTargets:
      | "404 List or selection not found"
      | "409 That would put more than 50,000 entries in your Lists. Remove some, then try again."
      | "500 Failed to add to Lists";
    removeTargets: "404 List not found" | "500 Failed to remove from List";
    get: "404 List not found" | "500 Failed to get list";
    update: "404 List not found" | "500 Failed to update list" | "List saved";
    remove: "404 List not found" | "500 Failed to delete lists";
    removeMembers: "404 Selection not found" | "500 Failed to remove from List";
    members: "404 List not found" | "500 Failed to load List";
    moveMembers:
      | "404 List or selection not found"
      | "500 Failed to save List order"
      | "List order saved";
  }
>);

void (true satisfies Equal<
  Wire<typeof MfcItems>,
  {
    ingest:
      | "409 Your Item Database is full. One account can hold 20,000 Items."
      | "500 Failed to save item"
      | RefusedPage;
  }
>);

void (true satisfies Equal<
  Wire<typeof Orders>,
  {
    ids: "500 Failed to get orders";
    rows: "500 Failed to get orders";
    get: "404 Order not found" | "500 Failed to get order";
    items: "500 Failed to get order items";
    itemIds: "500 Failed to get order items";
    itemRows: "500 Failed to get order items";
    itemReleases: "500 Failed to get order item releases";
    mergeDraft: "404 One or more orders not found" | "500 Couldn't load the orders to merge.";
    newOrderDraft: "404 Order items not found" | "500 Couldn't load the selected items.";
    merge:
      | "404 One or more orders not found"
      | "500 Failed to merge orders"
      | "Orders merged successfully";
    split:
      | "404 Order items not found"
      | "409 This was already saved with different choices"
      | "500 Failed to split orders"
      | "Items split successfully";
    moveItems:
      | "404 Order items not found"
      | "404 Order not found"
      | "500 Failed to move items"
      | "Items moved successfully";
    move: "404 One or more orders not found" | "500 Failed to move orders" | "Orders moved";
    moveOrderItems:
      | "404 Order items not found"
      | "404 Order not found"
      | "500 Failed to move order items"
      | "Order items moved";
    update: "404 Order not found" | "500 Failed to update order" | "Order updated successfully";
    moveOnBoard:
      | "404 One or more orders not found"
      | "404 Order not found"
      | "500 Failed to move order"
      | "Order moved";
    fill:
      | "404 One or more orders not found"
      | "500 Failed to fill orders"
      | "Orders filled successfully";
    remove:
      | "404 One or more orders not found"
      | "409 These orders hold more than 5,000 items. Delete fewer orders at once, or remove some items first."
      | "500 Failed to delete orders";
    removeItems: "404 One or more order items not found" | "500 Failed to delete order items";
    removeItem: "404 Order item not found" | "500 Failed to delete order item";
  }
>);

void (true satisfies Equal<
  Wire<typeof Search>,
  {
    command: "500 Failed to search";
    items: "500 Failed to search item database";
    entries: "500 Failed to search entries";
    entryNames: "500 Failed to load entry names";
    suggestedEntries: "500 Failed to load your most used entries";
    orders: "500 Failed to search orders";
  }
>);

void (true satisfies Equal<
  Wire<typeof Settings>,
  {
    accountType: "500 Failed to check account type";
  }
>);

void (true satisfies Equal<
  Wire<typeof Trash>,
  {
    list: "500 Failed to load Trash";
    restore:
      | "404 This is no longer in Trash"
      | "409 Its item is no longer in your item database."
      | "409 Its list is gone. Restore the list first."
      | "409 Its order is gone. Restore the order first."
      | "409 This can't be restored."
      | "409 This is too much to restore at once. Restore fewer things at a time."
      | "409 What you removed was deleted too. Restore that first."
      | "409 That would put more than 50,000 entries in your Lists. Remove some, then try again."
      | "500 Failed to restore";
    purge: "404 This is no longer in Trash" | "500 Failed to delete from Trash";
  }
>);

void (true satisfies Equal<
  Wire<typeof Vocabulary>,
  {
    read: "500 Failed to load your suggestions";
    renameShop: "500 Failed to rename the shop";
  }
>);

void (true satisfies Equal<
  Wire<typeof Wishlist>,
  {
    list: "500 Failed to load Wishlist";
    move:
      | "404 Wishlist Item not found"
      | "500 Failed to save Wishlist order"
      | "Wishlist order saved";
    add: "404 Item not found" | "500 Failed to add to Wishlist";
    remove: "500 Failed to remove from Wishlist";
  }
>);
