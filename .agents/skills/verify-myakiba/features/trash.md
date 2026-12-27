# Trash and Undo

A user deletes an Order, a Collection Item, an Order Item, a List or a List Member with one click, and one click on `Undo` or Cmd+Z brings it back whole. The Trash page keeps deleted Orders, Collection Items and Lists for 30 days.

## Sub-features

- `undo-button` brings back the delete its toast names.
- `undo-keys` undoes the newest delete, then the one before.
- `trash-restore` restores one row from the Trash page.
- `trash-delete-forever` deletes one row, after a question.
- `trash-empty` deletes every row, after a question.

## How to get to it (user POV)

- The toast after any delete.
- Sidebar link `Trash`, or `<url>/trash`.

## Driving it with preview tools

Preconditions:

- Signed in per `sign-in.md`. `$H seed-items <run>` has run. One Collection Item for `Verify Figure Alpha` exists per `collection.md`, it is in one List per `lists-and-wishlist.md`, and one Order exists per `orders.md`.

- **Undo with the button.** On `/collection`, click `role=button[name='Open menu'] >> nth=0`, then `role=menuitem[name='Delete item']`. The toast reads `Moved to Trash` and `Verify Figure Alpha`. Click `role=button[name='Undo']`. The toast reads `Restored`, the row is back without a reload, and the List page shows it in its place. Removing a List Member instead reads `Removed from List`, and its Undo `Back in List`.
- **Undo with the keys.** Delete the Collection Item, then an Order on `/orders`. Press `Meta+z` twice. `$H logs <run>` has two more `POST /api/trash/restore`, the Order's first, and `$H psql <run> "select count(*) from trash"` is `0`.
- **Restore from the page.** Delete the Order, then open `/trash`. The row reads the Order's title and `30 days left`. Click `role=button[name='Restore <title>']`. The row leaves and `/orders` lists the Order.
- **Delete forever.** Delete the Order again. On `/trash`, click `role=button[name='Delete <title> forever']`, then `role=dialog >> role=button[name='Delete forever']`. The toast reads `Deleted forever`, `$H logs <run>` has `DELETE /api/trash`, and the page reads `Trash is empty`.
- **Empty Trash.** Delete the List and the Collection Item. On `/trash`, click `role=button[name='Empty Trash']`, then `role=dialog >> role=button[name='Empty Trash']`. The toast reads `Trash emptied`, and the page reads `Trash is empty`.

## Gotchas

- The `Undo` button leaves after 10 seconds, or later while the toast is hovered or focused. The keys work until the tab reloads.
- By keyboard, `F6` moves focus to the toasts. `Tab` then reaches the newest toast, and a second `Tab` its `Undo`.
- Move between pages with the sidebar links. `preview_navigate` reloads the tab, which forgets every Undo.
- An `Ordered` item taken out of an Order that is then deleted cannot come back first. Its `Restore` reads `Couldn't restore` and `Its order is gone. Restore the order first.`, and the row stays.
- An `Owned` Order Item taken out of its Order and List Members never show on the Trash page. Only Undo brings them back.
