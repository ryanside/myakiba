# Collection

A user sees the Items they own in table, grid and gallery views with running totals, searches them, edits a row, fills one field across selected rows, and deletes a row. Items join the Collection through the Add page.

## Sub-features

- `collection-add` adds Items from the toolbar's `Add` link, which opens the Add page with the Collection preset.
- `collection-views` switches between compact table, table, grid and gallery views.
- `collection-search` filters the list from the search box.
- `collection-filters` applies each pick in the `Filters` menu at once, and shows each active filter as a chip whose text edits it and whose × removes it, unless a pressed quick filter already shows it, and keeps the pressed quick filters when the Category chip is removed. It has the quick filters `All`, `Figures`, `Goods` and `Media`.
- `collection-order` arranges the rows by hand.
- `collection-edit` edits a row's fields in the `Edit Item` sheet.
- `collection-fill` writes one field to every selected row.
- `collection-delete` deletes a row with one click.

## How to get to it (user POV)

- Sidebar link `Collection`, or `<url>/collection`.
- The page toolbar's `Add` link opens `/add?to=collection&returnTo=%2Fcollection`.
- A row's `Edit item` and `Open menu` buttons, and the action bar that appears when a row is selected.

## Driving it with preview tools

Preconditions:

- Signed in per `sign-in.md`. `$H seed-items <run>` has run. The user has no collection rows: `$H psql <run> "select count(*) from collection"` is `0`.

- **Empty state.** `preview_navigate` to `<url>/collection`. The title is `Collection - myakiba`, the table shows `No data available`, and the `total items` card shows `0`. The other cards are `item spend`, `added this month` and `average cost`.
- **Add an Item.** Follow **Preset destination** in `add.md`. Back on `/collection`, the row reads `Verify Figure Alpha`, `MFC #900001`, `Prepainted`, and `total items` shows `1`.
- **Switch views.** Click `role=button[name='Grid view']`, then `Gallery view`, then `Table view`. Each view lists the same title, the clicked button has `aria-pressed="true"`, and `localStorage` key `collection:viewMode` holds `"grid"`, `"gallery"`, then `"table"`.
- **Search.** Type `Plush` into `role=textbox[name='Search Collection']`, then `preview_wait_for` with `urlIncludes: "search=Plush"`. Only titles containing `Plush` remain, or `No data available`. Click `role=button[name='Clear search']`: the box is empty and keeps the focus, the URL loses `search`, and the button is gone.
- **Filter chips.** `preview_navigate` to `<url>/collection?shop=["AmiAmi"]&paidMin=1000&paidMax=2000&search=Verify`. `role=group[name='Active filters']` holds `Shop: AmiAmi`, `Price: $10.00 – $20.00` and `Clear all`. Click `role=button[name='Remove filter Shop: AmiAmi']`. The chip goes, the URL loses `shop`, focus moves to the Price chip, and `Clear all` is gone. Navigate to the same URL again and click `role=button[name='Clear all']`: the row is gone, focus moves to `Filters`, and the URL keeps only `search`.
- **Quick filter.** Click `role=button[name='Goods']`. The URL's `category` lists the goods categories, and only those Items remain. Click `role=main >> role=button[name='All']` to clear it.
- **Edit.** Click `role=button[name='Edit item'] >> nth=0`. The sheet `Edit Item` opens. Click `role=dialog >> role=button[name='8.5 stars']`, then `role=dialog >> role=button[name='Update']`. The toast reads `Item updated`, the row's Score reads `8.5`, `$H logs <run>` has `PUT /api/collection/<id>`, and `$H psql <run> "select score from collection"` returns `8.5`.
- **Select a row.** Click `role=main >> role=checkbox[name='Select row'] >> nth=0`. The page reads `1 selected · 1 item`, and a toolbar shows `Assign Order`, `Fill`, `Add selected items to List`, `Delete` and `Clear selection`.
- **Fill.** Click `role=toolbar >> role=button[name='Fill']`. The dialog `Fill all` lists `Price`, `Count`, `Condition`, `Shop`, four dates, `Shipping Method`, `Score`, `Tags` and `Notes`. Click `Shop`, type `Verify Shop` into `role=dialog[name='Fill all'] >> role=combobox[name='Shop']`, and click `role=button[name='Fill 1 selected']`. The toast reads `Filled Shop on 1 item`, the selection stays, `$H logs <run>` has `PUT /api/collection/fill`, and `$H psql <run> "select shop from collection"` returns `Verify Shop`.
- **Escape order.** Open `Fill` again and press `Escape`. The `Fill all` dialog closes and the toolbar and selection stay.
- **Delete.** Click `role=button[name='Open menu'] >> nth=0`, then `role=menuitem[name='Delete item']`. The toast reads `Moved to Trash` and the Item's title, the row disappears, `$H logs <run>` has `DELETE /api/collection`, and `$H psql` no longer returns it.

## Gotchas

- The page lists `Owned` rows only. An Order Item that is `Ordered` or `Shipped` is a `collection` row in SQL but does not show here, and `total items` does not count it.
- The row menu holds `View details` (to `/item/<externalId>`), `Open on MFC` (a link to `https://myfigurecollection.net/item/<externalId>` that opens a new tab, absent on a custom Item), `Add to List`, `Assign order` and `Delete item`. With two or more rows, sorted by Manual, unfiltered and not in the Masonry layout, it also holds `Move to top` and `Move to bottom`. A move toasts `Moved to bottom` or `Moved to top` and sends `PUT /api/collection/order`.
- The `Edit Item` sheet also edits `Price`, `Count`, `Status`, `Condition`, `Shop`, the release, four dates, `Shipping Method`, `Tags` and `Notes`.
- The search box has the placeholder `Search`, but its accessible name is `Search Collection`.
- The view mode persists in `localStorage` under `collection:viewMode` for this origin. With none saved, the page opens on `Grid view` below 768 px and on `Compact table view` above it.
- The `Filters`, sort and `Columns` buttons lose their visible text when the toolbar is narrower than 58rem, which a 1100 px window already is. Keep the preview at its default width. The sort and `Columns` buttons have the role `combobox`. The sort button shows the current sort, and its name is `Sorted by Manual` at first.
- In the grid view a row's checkbox is `Select <title>`, not `Select row`, and `Deselect <title>` once checked.
