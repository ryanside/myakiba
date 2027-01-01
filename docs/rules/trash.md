# Trash and Undo

## Deletes

- Every delete of Orders, Collection Items, Order Items, Lists and List Members writes what it took to `trash` through `moveToTrash` in its own transaction, and answers `{ batchId, count, trashed, title }`, where `trashed` counts what the Trash page shows; when that write fails, nothing is deleted. Unticking a List and taking an Item off the Wishlist are toggles and write no Trash.
- No page, count or total reads `trash` but the Trash routes, which show Orders, Collection Items and Lists, and not a detached Order Item or List Members, which only Undo restores.
- `deleted_at` is `clock_timestamp()`, read after the delete holds its locks, so the later time is the delete that took effect later.
- A row leaves after 30 days: no route finds an older one, and its user's next delete sweeps it.
- What the Trash page does not show can leave sooner, because the same Order Items and List Members can be removed again and again and Empty Trash does not take them. Once an account holds more than 50,000 detached Order Items and List Members in Trash (`MAX_UNDO_ONLY_ROWS` in `apps/server/src/lib/trash/trash.ts`), each delete drops its oldest removals past that number. The delete that is running does not count and is never dropped.
- A removal is dropped whole, so no Undo restores half of a delete. When it also deleted Ordered or Shipped items, those stay on the Trash page until their 30 days are over, and only its Undo is gone. A removal another write holds a row of waits for a later delete.
- The query that drops old rows finds them by primary key, not with a join. With a join, a delete takes minutes while Postgres's row counts for `trash` are out of date, as after a large removal. It also has Postgres plan each delete afresh, because a plan kept from a nearly empty Trash is slow later. It does not check the user, the date or the removal again when it locks a row, so no write may change a row's `user_id` or `deleted_at`, or move it into another removal.
- One request loads a bounded number of rows into the server. A delete of Orders that hold more than 5,000 items answers 409, and so does a restore of more than 5,000 items or 50,000 List Members, both before a snapshot is read. One record always passes that check, because an Order deleted before the limit can hold more and cannot be split. An account's Lists hold at most 50,000 List Members (`MAX_LIST_MEMBERS_PER_ACCOUNT` in `apps/server/src/lib/list-members.ts`), so every other delete stays under that too. An Undo that no longer fits is refused and keeps its rows in Trash, also in an account that was over the limit before it existed: letting it through would let deletes, adds and Undos fill Lists without end.
- Every insert of a List Member goes through `insertListMembers`, which counts under a lock of its own. That lock is the last one a write takes.

Enforced by: `apps/server/src/routers/bulk-rows.test.ts` for those limits, `apps/server/src/routers/trash/restore.test.ts`, whose first tests delete through every route and whose last ones pass the cap, `apps/server/src/routers/trash/locks.test.ts` for two deletes that wait for each other and a capped removal another write holds, and `apps/server/src/routers/owner-isolation.test.ts` for another user's ids. A new delete route, a new reader of the table, and a new insert of List Members are judgment.

## Snapshots

- A `trash` snapshot holds every column of `order`, `collection`, `list` and `list_member`.
- A new column on one of them needs a field in `ROW_SCHEMAS` in `apps/server/src/lib/trash/snapshot.ts`, with a default, because rows already in Trash lack it.
- Renaming a column, or removing an enum value, raises `TRASH_VERSION`, and `readTrashRow` converts the older rows until the last is 30 days old.

Enforced by: `apps/server/src/lib/trash/snapshot.test.ts` for a missing or extra column. The default and the version are judgment.

## Undo

- In the web app a delete of an Order, a Collection Item, an Order Item, a List or a List Member asks nothing. Its command sets `sentOnce: offersUndo(…)` from `apps/web/src/data/undo.tsx`, which remembers the delete when it is sent, before the server answers, and shows the Undo toast.
- Cmd+Z or Ctrl+Z undoes the newest delete left, then the one before, and never an older one in place of a delete still in flight. The Z key's place counts when it types a letter of another script, as on a Russian keyboard. In a text field, a dialog or an open cell editor the keys stay the browser's, and on a closed dropdown they undo.
- A failed delete leaves nothing to undo, and an account change forgets every delete and closes every toast, so none names a record of the account before.
- The control that sent a delete is off until that delete finishes, and the same delete sent again before its answer, from that place or another, joins the first, so a second press sends nothing, however quick.
- A List Member leaves its List before the server answers, and a failed removal puts back only its own rows, each at its place.
- In a list that loads as it scrolls, an Undo puts each row back at its place, the count follows, and the window stays at its pixel.
- The toast after an Undo counts what came back, not what was deleted.
- A toast links to the Trash page with "View Trash" only when the delete put everything it took there (`movedToTrash` in `apps/web/src/data/deleted-words.ts`), and when a partial Undo left a record or the server refused the Undo with 409. The page hides the other removals, so their toasts never name it.
- A toast has at most one button. A refused or failed Undo offers "Try again" when it has no "View Trash", except when nothing is left to restore (404), or when the account is over the hourly restore limit (429) and the Trash page shows what was deleted. A removal the page hides keeps "Try again", because on a phone that button is the only way back. After a 429 Cmd+Z still undoes the delete.
- A page whose record was deleted is left only while the collector is still on it.
- Only Delete forever and Empty Trash, on the Trash page, ask.

Enforced by: `apps/web/src/data/undo.test.tsx`, `apps/web/src/components/auth/undo-in-app.test.tsx`, `apps/web/src/components/undo-in-lists.test.tsx`, `apps/web/src/components/expanded-row-keys.test.tsx`, `apps/web/src/components/late-delete-answer.test.tsx`, `apps/web/src/data/account-change.test.tsx`, `apps/web/src/components/one-click-deletes.test.tsx`, `apps/web/src/components/trash/trash-page.test.tsx`, `apps/web/src/components/orders/order-page-delete.test.tsx` and `apps/web/src/components/lists/list-member-removal.test.tsx`, and `apps/web/e2e/ordered-list.e2e.test.ts` for the window's place, which neither `bun run test` nor CI runs. A new delete command is judgment.

## Account change

- When another account signs in, the `(app)` layout mounts again, so no dialog or editor of the last account stays, and a normal start mounts it once.
- A write waiting for the network is dropped when the tab hears of the new account before it is back online; otherwise it goes out as that account. A permanent delete, Empty Trash or Delete forever, is never kept for later: offline it fails at once, through its command's `networkMode: "always"`.
- A write answered after the change shows no toast, runs no callback, rolls nothing back and refetches nothing. `apps/web/src/data/client.ts` does this for every command. State kept outside react-query, such as the Add page's pick rows, belongs to the signal `accountOf` returns, which aborts at the change.

Enforced by: `apps/web/src/components/auth/undo-in-app.test.tsx`, `apps/web/src/data/account-change.test.tsx`, `apps/web/src/data/resources/add.test.tsx` for picks, and `apps/web/src/components/trash/trash-page.test.tsx`. A new permanent delete, and a write that is not a command, are judgment.
