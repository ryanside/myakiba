# Orders and Collection Items

## Edit queue

- An editor opens on what the page shows, edits still waiting included, and its save holds only what the collector typed or picked since then.
- On a saved Order, an Order edit, Paid change or Order Fill sends only those fields, copies only those to Order Items, and its command sets `queue: ORDER_EDITS`, so the tab sends them one at a time in the order it receives them.
- The Dashboard board's drops, dates and Paid wait in the same queue, and a new write from the board joins it and shows on its card through `withCardWrite` in `apps/web/src/data/resources/dashboard.ts`, where a fee edit changes the card's total too.
- A delete of Orders waits in that queue too, so it goes out after the edits and drops made before it. Until its turn its Orders stay on the page with their controls off.
- That queue is the only home of an unsaved Order edit or Paid change. A page shows Orders through `useWaitingEdits`, which puts the queue's edits on them until each save settles, so an Order cell keeps no copy of its own. The cache holds only what the server confirmed, and a saved edit goes into every cached copy of its Order before the refetch, which the queue does not wait for.
- Collection Item edits work the same way through `useWaitingItemEdits`, on the Collection page, an Order's items and an Item's page, but they have no queue, so two save side by side and the newer one shows.
- A form whose draft the server builds from Orders waits for `useOrderEditsUnsaved`.
- A GET, a PUT, a DELETE and a session check fail after 30 seconds, so one that never answers cannot hold the queue. No other request has a limit, since a slow create that seemed to fail would be sent again.
- A failed refetch keeps the Order page and the Orders page on screen, with any open editor, unless the server says the Order is gone.
- A new popover cell gives focus back to its trigger on Enter and Escape, and writes nothing once it has closed.

Enforced by: `apps/web/src/components/cells/inline-cell-session.test.tsx`, `apps/web/src/components/cells/inline-notes-cell.test.tsx`, `apps/web/src/components/cells/popover-multi-input-cell.test.tsx` and `apps/web/src/components/order-page-edit.test.tsx` for what an editor opens on and saves, `apps/web/src/components/order-edits.test.tsx` and `apps/web/src/components/order-edits-filtered.test.tsx` for what the Order page and the Orders table show in each order a read, a save and a refetch can finish, `apps/web/src/components/item-edit.test.tsx` for the fields an item edit sends, `apps/web/src/components/item-edit-answers.test.tsx` for an item edit that saves while its item is read again, `apps/web/src/components/dashboard/board-and-orders.test.tsx` for an Order edit on both the board and the Order's page, `apps/web/src/components/orders/order-detail-error.test.tsx` for a failed refetch, `apps/web/src/components/orders/order-submit.test.tsx` and `apps/web/src/components/orders/orders-columns.test.tsx` for the fields sent and the drafts that wait, `apps/web/src/data/resources/order-queue.test.tsx` and `apps/web/src/data/resources/orders.test.tsx` for the queue, and `apps/web/src/lib/treaty-client.test.ts` for the time limits. A new editor or Order writer is judgment.

## Status dates

- Changing a saved Order's or Collection Item's Acquisition Status to Shipped sets its blank Shipping Date, and changing it to Owned sets its blank Collection Date. Turning a saved Order's Paid from no to yes sets its blank Payment Date on the Order alone, never on an Order Item.
- The date is the collector's local day, sent as a required `today` query (`YYYY-MM-DD`) on `PUT /api/orders/:orderId`, `PUT /api/orders/:orderId/board-move`, `PUT /api/orders/fill`, `PUT /api/collection/:id` and `PUT /api/collection/fill`. A request without `today` or with a `today` Postgres cannot store (such as a day in year zero) answers 422 and writes nothing. The server never uses its own clock for this rule.
- A date sent in the same write wins. A blank date sent beside the change still becomes today. A date already set stays when the write does not send it. The rule itself never replaces or clears a date; a write that sends a blank date stores the blank unless that same write moves the row to that date's status or Paid.
- A row already Shipped gets no Shipping Date from the rule, one already Owned gets no Collection Date, and an Order already Paid gets no Payment Date. The rule holds in both directions: Owned back to Shipped dates a blank Shipping Date. Entering a date sets no status and no Paid. Each row is judged by its own old status and its own date.
- When Cascade to Items or an Order fill changes an Order Item to Shipped or Owned, that Order Item takes today in its own blank date. A date set on the Order this way is not copied to its Order Items. In an Order edit, Acquisition Status is copied to Order Items last, so a date the same edit copies stays in place of today.
- Creating rows dates nothing: the Add Page commit, Order Merge, and moving or assigning Collection Items to a new Order. A restore from Trash dates nothing either: every row comes back as it was.
- The rule is written once, in `reachedDates` in `apps/server/src/lib/reached-dates.ts`. The web app does not repeat it. Any new write that sets Acquisition Status or Paid on a saved row requires `today` and calls `reachedDates`.
- Only a drop on the board writes `order.board_place`: the place lapses by itself when the Order's status or its column's date changes.

Enforced by: `apps/server/src/routers/reached-dates.test.ts` for the four edit and fill routes, the three states, kept dates, sent or blank dates, moving back and the 422 when today is missing or in year zero; `apps/server/src/routers/orders/board-move.test.ts` for a move on the board; `apps/web/src/queries/today.test.ts` for the web app's eight write calls sending the local day, not UTC. A new status or Paid writer is judgment.

## Lock order

- Trash rows lock first, then Lists, Items, Orders, Collection Items and List Members, each in id order.
- A delete takes no Trash lock it could wait on: it inserts its rows last, and its sweep of the user's expired rows and of the oldest removals past the cap skips locked ones. An Order Merge locks the Trash rows that go back into its Orders, then the Orders and their items, and starts over when a removal it waited for added another.
- Every route that writes an Order and its Collection Items, or several Collection Items, locks the Orders, then the items, each in id order, with a locking read before it writes, so two such writes at once both finish instead of one answering 500 with `deadlock detected`.
- A route that reaches an item before its Order, such as a Collection edit or an Item Refresh, locks both through `lockCollectionItemsAfterTheirOrders` in `packages/db/src/order-release-date.ts`, which reads the Orders again when an item moved to another Order meanwhile.
- A move locks its target Order first. A removal of Order Items, a delete of Collection Items, a split and a merge lock their items in id order before they write them.
- List Members come after their Lists and their targets: a route that deletes or moves several of them, and a delete of a Collection Item, an Order or a List, which cascades to them, first locks them in id order through `lockListMembers` in `apps/server/src/lib/list-members.ts`.
- A delete of Orders locks their items FOR UPDATE, so its delete takes no lock in plan order.
- An add of targets to Lists locks the Lists, then takes KEY SHARE on the targets, Items, then Orders, then Collection Items, each in id order, not in the order they were sent, since an Item Refresh locks its Item before that Item's Orders and Collection Items.
- A write that puts a Collection Item in another Order also sets its `order_rank` to null.

Enforced by: `apps/server/src/routers/orders/fill.test.ts`, `apps/server/src/routers/orders/move.test.ts`, `apps/server/src/routers/orders/shop-rename.test.ts`, `apps/server/src/routers/orders/remove-items.test.ts`, `apps/server/src/routers/collection/fill.test.ts`, `apps/server/src/routers/collection/move.test.ts`, `apps/server/src/routers/item/resync.test.ts`, `apps/server/src/routers/lists/routes.test.ts`, `apps/server/src/routers/trash/locks.test.ts` and `apps/server/src/routers/trash/undo-races/`, each of which holds one row so that two writes meet in the order that deadlocked. A new writer of an Order, its items or List Members is judgment.
