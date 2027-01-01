# Overview pages

A user reads their totals on the dashboard, upcoming releases on the calendar, spending on the expenses page and breakdowns on the analytics page. They browse every Item they have saved in the Item Database, open an Item's page, and jump anywhere with the command palette. These pages read what the Add page, Collection and Orders wrote.

## Sub-features

- `dashboard-cards` shows total items, total spent, active orders and unpaid costs. Each card opens the page that shows the same number.
- `dashboard-monthly` shows one month's Items, Orders and costs in the `Monthly` tab.
- `calendar-releases` shows a year of months with their counts, one month's releases by date, the month's Order Total and Unpaid Costs, a Paid filter and Wishlist releases.
- `dashboard-board` shows the Orders that need attention now as cards in `Ordered`, `Shipped` and `Owned` columns: overdue or releasing by the end of the month after next, every Shipped one, and those collected in the last 30 days. A column runs by date, and a dropped card keeps its place while the others follow their dates. A column that leaves Orders out says how many it shows and links to all of them. `orders.md` drives its Paid checkbox.
- `expenses` shows spend by collection, orders and shipping, with a shops table.
- `analytics` shows counts and spend by artist, character, origin, company, shop, scale and more.
- `item-database` lists every Item in the user's Item Database.
- `item-page` shows one Item with its releases and the user's Collection Item, and starts adds, the Wishlist toggle and List adds.
- `command-palette` searches pages, Lists, Orders, the Item Database, characters and Shops from the header.

## How to get to it (user POV)

- Sidebar links `Dashboard`, `Calendar`, `Analytics`, `Expenses` and `Item Database`, at `/dashboard`, `/calendar`, `/analytics`, `/expenses` and `/items`.
- An Item's title anywhere links to `<url>/item/<externalId>`, for example `/item/900001`.
- The header's `Search` button, or `Meta+k`, opens the command palette.

## Driving it with preview tools

Preconditions:

- Signed in per `sign-in.md`. `$H seed-items <run>` has run. One Collection Item and one unpaid Order exist per `collection.md` and `orders.md`.

- **Dashboard.** `preview_navigate` to `<url>/dashboard`. The title is `Dashboard - myakiba`. Read `document.querySelector('main').innerText`. With one `Owned` Collection Item and one unpaid `Ordered` Order, `total items` reads `1`, `active orders` reads `1`, and `unpaid costs` reads the Order's total with `1 order`. The board's columns are `Ordered`, `Shipped` and `Owned`. `$H logs <run>` has `GET /api/dashboard`. Click `role=tab[name='Monthly']`: the URL gets `tab=monthly`, and the cards are `total items`, `total orders`, `paid costs` and `unpaid costs` for the current month. Click `role=tab[name='Overview']`, then `main a[href^='/orders?paid']`: the Orders page shows the same count and `unpaid costs`.
- **Calendar.** `preview_navigate` to `<url>/calendar`, then click the seeded release month in the year, such as `role=button[name^='December 2026']`, or `role=button[name='Next month']` until the URL's `month` is that month. A month with nothing in it shows the next month that has releases under `Next up in`, or the last one under `Most recent in` when none comes later. The calendar shows a release only when a Collection Item of yours uses it, in an Order or not. With all three seeded Items added, the day's button is named `filter <date> (3 releases)` and the page lists the three titles under that date. With fewer added, it counts and lists only those. A window under 768 px leaves the days out. When an Order's Order Release Date falls in the month, `Order Total` and `Unpaid Costs` show above the year on both tabs. `role=button[name='Unpaid']` puts `paid=false` in the URL and narrows the cards, the year's counts and both amounts. `role=button[name='Wishlist']` puts `wishlist=true` in the URL and adds the month's releases of Wishlist Items, each marked `Wishlist`, without changing the amounts.
- **Expenses.** `preview_navigate` to `<url>/expenses`. The title is `Expenses - myakiba`. The page has the views `Collection`, `Orders` and `Shipping`, the ranges `This year`, which it opens on, `Last year` and `All time`, and a `Shops` table for the view and range. That table counts only Paid Orders in the `Orders` view, and an undated Collection Item shows only under `All time`. With a year on, a paid Order with no date and a total above zero adds `<amount> in Orders not included (no date)` under `Spend`, and a priced Collection Item outside an Order with no date adds `<amount> in Collection`. Each opens a page that lists only those.
- **Analytics.** `preview_navigate` to `<url>/analytics`. The title is `Analytics - myakiba`. Sections `artists`, `characters`, `origins` and `companies` each show `Top by Count` and `Top by Spend`, and link to `/analytics/<section>`. Seeded Items have no entries, so each reads `No data`. The `shops` and `scales` sections need no entries. They list the shops of `Owned` Collection Items that have one, and the scales of the `Prepainted` ones. On `/analytics/<section>` with more than 24 rows, expand a row and scroll to the end: the next rows load with numbers that run on, the row stays open, and the table has no page buttons. The pager inside an expanded row stays.
- **Item Database.** `preview_navigate` to `<url>/items`. The title is `Item Database - myakiba`, the page reads `3 Items`, and each seeded title links to its Item page. The search box is `Search the Item Database`. With more than 24 Items, scroll to the end: the next 24 load under the ones shown, and the page has no page buttons. Open a late Item and go back: every loaded Item is still there.
- **Item page.** `preview_navigate` to `<url>/item/900002`. The title is `Verify Figure Beta - myakiba`. The page shows `Releases` with the seeded date, `Standard` and `¥25,000`, the category and scale, and under `Your Collection` either the Collection Item or the links `Add to collection` and `Add to an order`.
- **Item Refresh is gated.** Click `role=button[name='Refresh item details']`. The dialog `Refreshing item details needs the myakiba extension` opens with the link `How to build it`, and nothing is fetched. Click `role=dialog >> role=button[name='Close']`.
- **Command palette.** Click `header >> role=button[name='Search']`. The dialog `Global Command Palette` opens. Type the title of an Item, owned or not, into `role=dialog[name='Global Command Palette'] >> role=combobox`, wait for its option, and click it. The URL becomes that Item's page. An Order's option names its Shop and its Acquisition Status with the status's icon, and has a badge for `Paid` or `Unpaid`. An Item's option names its category in the category's color. A character's and a Shop's option say how many the collector has, such as `2 in Collection`, and a setting's names its section. A page's and a List's option is its name alone. A Shop's option opens Orders or Collection filtered to the Shop. `View all items` opens `/items?query=<text>`. A setting's name, such as `currency`, finds it under `Settings`.
- **Proof.** Save a snapshot of each page, the `innerText` that holds the totals, and the SQL that explains them to `evidence/overview/`.

## Gotchas

- The command palette shows only the groups with a match, 3 results each and 5 Lists, and reads `No results found.` when there is none. Seeded Items have no entries, so a character needs its own `entry` and `entry_to_item` rows.
- An Item page is addressed by the MFC id. The item's own id, such as `verifyitem2`, appears only in Add links and wishlist routes.
- An Item page for an owned Item replaces the two Add links with `Add another copy`, `Edit collection item`, `Add collection item to List`, `Assign order` and `Delete collection item`. A copy in an Order has `Move item` in place of `Assign order`.
- The calendar's month and year live in the URL as `?month=12&year=2026`.
- Totals read in the user's display currency, per `settings.md`.
