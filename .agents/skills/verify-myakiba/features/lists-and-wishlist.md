# Lists and wishlist

A user groups Items, Collection Items and Orders into named Lists, and keeps a Wishlist of Items from their Item Database that they do not own yet.

## Sub-features

- `list-create` creates a List with a title and optional description.
- `list-edit` changes a List's title and description.
- `list-delete` deletes a List with one click and keeps its members' records.
- `list-add-member` adds an Item, Collection Item or Order to one or more Lists.
- `list-remove-member` removes a member with one click on the List page, or from the `Add to List` dialog.
- `wishlist-filter` narrows the Wishlist to `Upcoming` or `Released` Items.
- `wishlist-toggle` adds and removes an Item from the Wishlist on its Item page.

## How to get to it (user POV)

- Sidebar link `Lists`, or `<url>/lists`. A List opens at `<url>/lists/<listId>`.
- `Add Item to List` on an Item page, `Add to List` in a collection row's `Open menu`, and `Add to List` on an Order page or in an Order row's `Open menu`. The Collection and Orders toolbars have `Add selected items to List` and `Add selected orders to List`. All open the same `Add to List` dialog.
- Sidebar link `Wishlist`, or `<url>/wishlist`. The toggle sits on `<url>/item/<externalId>`.

## Driving it with preview tools

Preconditions:

- Signed in per `sign-in.md`. `$H seed-items <run>` has run. No List exists yet. One Collection Item for `Verify Figure Alpha` exists per `collection.md`, and one Order per `orders.md`.

- **Empty lists.** `preview_navigate` to `<url>/lists`. The page shows `No Lists yet`.
- **Create.** Click `role=button[name='New List']`. In the `Create List` dialog, type `Verify List` into `role=dialog >> role=textbox[name='Title']`, then click `role=dialog >> role=button[name='Create']`. The toast reads `List created`, the page reads `1 List`, `$H logs <run>` has `POST /api/lists`, and `$H psql <run> "select title from list"` returns `Verify List`.
- **Add a Collection Item.** On `/collection`, click the row's `role=button[name='Open menu']`, then `role=menuitem[name='Add to List']`. In the `Add to List` dialog, click `role=dialog[name='Add to List'] >> role=checkbox[name='Verify List']`, then `role=button[name='Save']`. The toast reads `1 Collection Item added to 1 List`, `$H logs <run>` has `PUT /api/lists/targets`, and `$H psql <run> "select item_id, collection_id, order_id from list_member"` returns one row with only `collection_id` set.
- **See the member.** `preview_navigate` to `<url>/lists/<listId>`. The title is `Verify List - myakiba`, the page reads `1 in this List`, and the member card reads `Collection Item` above `Verify Figure Alpha`.
- **Rename.** On the List page, click `role=main >> role=button[name='Edit']`. In `Edit List`, type `Verify List Renamed` into `role=dialog >> role=textbox[name='Title']` with `clear: true` and click `Save`. The toast reads `List updated`, the heading and the title show `Verify List Renamed`, and `$H logs <run>` has `PUT /api/lists/<id>`.
- **Remove the member.** Hover `role=main >> role=link[name='Verify Figure Alpha'] >> nth=0`, then click `role=button[name='Remove Verify Figure Alpha from List']`. The toast reads `Removed from List` and the List's title, with `Undo`, the page shows `This List is empty`, and `$H logs <run>` has `DELETE /api/lists/<id>/members`.
- **Add an Item.** On `<url>/item/900002`, click `role=button[name='Add Item to List']`, check `Verify List Renamed` in the same dialog, and click `Save`. The toast reads `1 Item added to 1 List`, and `list_member` has one row with only `item_id` set. The Item page reads `Lists: Verify List Renamed`.
- **Remove in the dialog.** Open the same dialog again. It reads `Already added.` Click `role=button[name='Remove 1 selected Item from Verify List Renamed']`. `$H logs <run>` has `DELETE /api/lists/targets` and the row is gone, with no toast and no Undo. Check `Verify List Renamed` and click `Save` to add the Item back, so that **Delete** has a member to clean up.
- **Delete.** On `/lists`, hover `role=main >> role=link[name='Verify List Renamed']`, click `role=button[name='Actions for Verify List Renamed']`, then `role=menuitem[name='Delete']`. The toast reads `Moved to Trash`, `No Lists yet` returns, `$H logs <run>` has `DELETE /api/lists`, `list_member` is empty, and the `item` row for `verifyitem2` is still in SQL.
- **Add an Order with a new List.** On an Order page, click `role=main >> role=button[name='Add to List']`. Type `Verify Inline List` into `role=dialog[name='Add to List'] >> role=textbox[name='New List']` and click `role=button[name='Create']`. The new List appears already checked. Click `Save`. The toast reads `1 Order added to 1 List`, and `list_member` has one row with only `order_id` set. This List stays for the rest of the run.
- **Wishlist add.** `preview_navigate` to `<url>/item/900002`. Click `role=button[name='Add to Wishlist']`. The button becomes `Remove from Wishlist` with `aria-pressed="true"`, `$H logs <run>` has `PUT /api/wishlist/verifyitem2`, and `$H psql <run> "select count(*) from wishlist_item"` is `1`.
- **Wishlist page.** `preview_navigate` to `<url>/wishlist`. The page reads `1 Item` and lists `Verify Figure Beta`. Click `role=button[name='Released']`: the page reads `No released items`. Click `role=main >> role=link[name='Show all']`. Hover `role=main >> role=link[name='Verify Figure Beta'] >> nth=0`, then click `role=button[name='Remove Verify Figure Beta from Wishlist']`. `Your Wishlist is empty` shows, `$H logs <run>` has `DELETE /api/wishlist/verifyitem2`, and the count is `0`.

## Gotchas

- A List page has no picker for new members. Members are added from the Item, Collection Item or Order that will join the List.
- `Save` in `Add to List` stays disabled until a List is checked.
- An Item, its Collection Item and its Order are three different members.
- The List page deletes its List too. Click `role=button[name='Delete List']`. The page returns to `/lists`, and `$H logs <run>` has `DELETE /api/lists`.
- The Wishlist is its own `wishlist_item` table, not a collection status. Its routes use the internal item id, not the MFC id.
- Adding to and removing from the Wishlist shows no toast, and removing has no confirmation. The one exception is `Remove from Wishlist` in the Add page's success toast, which answers with `1 item is no longer on your Wishlist`.
- A Wishlist tile's `Actions for <title>` menu holds `Add to Order` and `Add to Collection`. Both open `/add` with that Item as a row and save nothing. Hover the tile first.
