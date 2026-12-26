# Items

## Writers

- Only `apps/server/src/lib/item-database.ts` inserts into, updates, deletes from, merges into, copies into or truncates `item`, `item_release`, `entry` and `entry_to_item`, through Drizzle or raw SQL.
- No production file re-exports those tables, holds one in a binding of its own, or imports the whole schema module, which only `packages/db/src/client.ts` does.
- MFC ingest and Item Refresh call the writer, and the pure helpers that turn a parsed page into Item details live beside it in `apps/server/src/lib/item-details.ts`. The only other writers are the one-time ownership migration's `migrate.ts` and `seed.ts` in `packages/db/src/item-ownership/`, and the one-time release precision step `packages/db/src/release-precision/migrate.ts`, which makes one UPDATE of `date_precision` on `item_release` and no other write to these four tables. Tests may write these tables to set up rows.
- Give every new field reader or pattern in `packages/mfc/src/parse/` a row holding its worst 2 MB page in `packages/mfc/src/parse/adversarial.test.ts`, and turn a value too large for its column into an `unreadable …` warning.

Enforced by: `scripts/item-writers.test.ts`, which parses every production source file under `apps/` and `packages/` that git lists, JavaScript and .mts and .cts files included. It lets `packages/db/src/release-precision/migrate.ts` make its one UPDATE of item_release and flags an insert, a second update or a write to another Item table from that file, and any write from a file beside it. It sees a table through casts, parentheses, either branch of a conditional, either side of a logical operator and the last of a comma expression. It flags a table held in a variable, default parameter, class field, loop, return value or exported binding, and any namespace or dynamic import of the schema module outside `packages/db/src/client.ts`, which hands it to Drizzle. A write through a copy is judgment. A file that only reads a table imports it by name, and that is never flagged. A table passed into a function, SQL built by joining strings, and a DELETE whose unquoted alias has no AS and nothing after it are judgment. A new MFC field reader is judgment.

## Owner guards

`owner_id` on `item`, `entry` and `entry_to_item` is NOT NULL, so an Item, Item Entry or link insert without an owner does not compile, and Postgres rejects one with 23502. db-push installs the 9 owner guards after every push, because push does not read triggers.

A guard rejects, with SQLSTATE `23M01`, a write that points a reference at another user's Item, Item Entry, List, Collection Item or Order or at a release of another Item, that links an Item and an Item Entry of another owner, or that changes an owner. Each guard locks the row it checks, as a foreign key check does, and two installs at once both succeed.

Enforced by: `packages/db/src/owner.test.ts`, which the type check compiles, for the inserts and the NOT NULL columns; `packages/db/src/scripts/push-schema.test.ts` for the NOT NULL columns and the guards after every push; `packages/db/src/item-ownership/guards.test.ts` for the 23M01 rejections, the row locks and overlapping installs.

## Ownership

- Every Item, Item Entry and Item Entry link belongs to the user who saved it, and each user's Items are their own Item Database. A read that finds Items, Item Entries or Item Releases by id, MFC id or text filters by the viewer, so another user's ids answer 404 or nothing and leave that user's rows as they were. A page sent for an MFC id another user holds makes the sender's own Item, and an Item Refresh renames only the sender's Item Entries.
- Every List Member records its List's user.
- A route that takes an Item, release, Item Entry or List id joins the isolation test's table.
- When an Item Refresh deletes a release while a Collection edit or an Add commit selects it, the owner guard's rejection answers `ReleaseNotOfItem`, not a 500; any other guard rejection is a broken invariant.

Enforced by: `apps/server/src/routers/owner-isolation.test.ts`, which sends one user's ids from another user to every route that takes one, and the release races in `apps/server/src/routers/collection/routes.test.ts` and `apps/server/src/routers/add/commit.test.ts`. A route missing from its table is judgment.

## Pictures

`pictures:reconcile` only reports, and deletes nothing. It considers only `items/<64 hex>.<ext>` keys, shown when an Item's `image_key` equals the key, and with `--legacy` also root-level JPEG, PNG, WebP, GIF and AVIF files and `items/mfc/<id>/<hash16>.<ext>` keys, never another key.

Every read builds an Item's picture URL with `itemImageSql` in `apps/server/src/lib/item-image-url.ts`, so none returns a key.

Enforced by: `packages/db/src/pictures/reconcile.test.ts`, which needs a TEST_S3_URL and runs against MinIO in `.github/workflows/ci.yml`. `apps/server/src/routers/item-picture-urls.test.ts` checks the URLs, and a new read is judgment.

## Cmd+K

- Every Cmd+K result and "View all" opens a page that lists it.
- Cmd+K's Items and the Item Database page read one search, `itemSearch` in `apps/server/src/routers/search/item-search.ts`, so change it for both. The Item Database page is cut before its releases and badges are read, so read those through a subquery in the select list, not a join.
- A Shop opens Orders when an Order has it, else Collection, and is left out when neither page lists it. A character opens Collection when an Owned Collection Item has it, else the Item Database searched for its name.
- Cmd+K lists pages whose title starts with the search first, then results, then settings and pages found by another word, which wait for the results so Enter never opens one early.

Enforced by: `apps/server/src/routers/search/routes.test.ts`, `apps/server/src/routers/search/page-reads.test.ts`, `apps/web/src/lib/vocabulary-suggestions.test.ts` and `apps/web/src/components/command/app-command.test.tsx`.

## Text search

- A query that finds a user's rows by text in a column with a trigram index, today `item.title` and `entry.name`, matches `searchedText(column, search)` from `apps/server/src/lib/searched-text.ts` and filters by the owner.
- Every ILIKE on text a user types takes its pattern from `containing(search)` in the same file, so `%`, `_` and backslash match as plain text.
- A text without three letters or digits in a row may give the index no trigram to look up, so it would return every user's rows, and Postgres picks it once a connection has run the statement about five times. The Collection's `search` matches the bare column, because its plan starts from the viewer's Collection Items.

Enforced by: `apps/server/src/routers/search/short-search.test.ts`, which reads the generic plan of every statement that Cmd+K, the Item Database, the Item Entry filter and an Analytics section run, and their answers, and `apps/server/src/routers/search/plain-text-search.test.ts` for the plain text. A new text search is judgment.

## Analytics sections

An Analytics entry section filters `entry` by owner, with a search or without, so the plan Postgres keeps for every user starts from the viewer's Item Entries of that category.

Without the owner it starts from their Collection Items and reads every link of every category.

Enforced by: `apps/server/src/routers/analytics/section-read.test.ts`, which counts the Item Entries and links each statement of a section reads under its generic plan.
