# Server

## Operations

- A route reads or writes user data through a domain operation and answers with `serve(ctx, Module.op, input)`. Build it with `query` or `command` in the router's `module.ts`. A query or command body takes the scope and one input and returns a better-result `Result`: `Result.ok(value)`, or `Result.err(new X())` for an expected failure, where `X` is declared once, in its own file under an `errors/` folder, with `Failure(tag, category, message)`.
- That class is the only place its category and literal message are written, so reuse it rather than repeating the text.
- Write a string answer as `Result.ok("…" as const)`. Compose helpers that return Results with `Result.gen` and `yield* Result.await(...)`.
- Never call code that can throw inside Result.gen or a combinator callback; better-result rethrows it as a Panic, a defect.
- A broken invariant is `panic(...)`, with a message naming the invariant, the state seen and the operation: it answers a logged 500 with the operation's `internalErrorMessage`. Any other throw also answers that 500.
- An Err that is not a `Failure` is internal, and the op must list its class in `operational`, as `query` and `command` both allow. A listed error is an outage the op has no answer for, such as Redis not answering: it answers the same logged 500 a throw does, logged with the tagged error and its cause. A listed `Failure` fails to compile, and listing `Panic` or `UnhandledException` never lets a body return one.
- Wrap a throwing library call in `Result.tryPromise({ try, catch })` at its narrow edge; never wrap a body or a workflow in the bare `Result.tryPromise(fn)`, which turns a `panic` into an `UnhandledException`.
- A command runs in one transaction and rolls back on any Err or throw. A command's optional `before` runs first, reads `scope.pool` outside the transaction and hands the body its value with `scope.proceed(value)`, so the body must re-check inside the transaction anything it writes against. `before` never writes.
- A command that must commit a record before an effect outside the database, such as a picture's ledger row before the picture is stored, declares `commitFirst` and `store`: the kernel runs `commitFirst(tx, viewer, value)` once, after `before` proceeds, in a short transaction of its own that commits at once, so the body's rollback never undoes it, then `store` outside any transaction with what `commitFirst` returned. `commitFirst` alone is handed a `Tx`, and `store`'s Err answers without the body. Nothing `before` or `store` does outside the database, such as storing a file, is ever rolled back.
- A query reads from `scope.pool`, so its parallel reads may see different commits; one whose reads must agree sets `snapshot: true` and reads from `scope.tx`.
- A query sets `plan: "custom"` when Postgres's one plan for every collector is slow for the largest. The kernel then sends all of its reads, prepared ones too, to `customPlanDb`, a second pool that plans each statement again per call. Measure first, because planning costs time and `search/items` got slower with it. It does not combine with `snapshot: true`. The pool sends `plan_cache_mode` when it connects, which a connection pooler such as PgBouncer may refuse.
- A moved router does not import `@myakiba/db/client` or elysia's `status`.

Enforced by: `apps/server/src/domain/kernel.type-test.ts`, `apps/server/src/domain/kernel.test.ts`, `apps/server/src/routers/wire.type-test.ts`, `apps/server/src/routers/custom-plans.test.ts` for which reads have custom plans, and `no-restricted-imports` in `oxlint.config.ts` (S2). Identifying throwing calls and the bare tryPromise ban are judgment.

## List endpoints

- A list endpoint returns `Result.ok(await paginate(request, { select, rows, sortBy, tiebreak, totals }))`, or the same with `paginateBy(window, { select, rows, orderBy, uniqueKey, totals })` when its order is fixed. `rows` builds the filtered rows from `select`, and `totals` names each sum, count or joined value. `sortBy` names a column for every sort key the contract accepts, and the tiebreak ends in a primary key. `uniqueKey` sorts last and is unique in `rows`.
- A field `paginate` lists in `onlyOnFirst` is computed for the first `count` matches only and is null after them.
- Lists total through paginate and paginateBy only: the kernel uses window totals over the filtered rows, in the page's own statement, and past the end it reads the totals, then the page again only if rows have arrived. A DISTINCT source panics: page a subquery. Do not write a window total such as `COUNT(*) OVER ()` anywhere else.

Enforced by: `apps/server/src/domain/kernel.type-test.ts`, `apps/server/src/domain/paginate.test.ts`, `apps/server/src/routers/list-totals.test.ts`, `apps/server/src/routers/list-snapshot.test.ts` and `myakiba/no-window-total` (S2, S9).

## Creates

- A route that creates a row takes an optional `commitId` and writes inside `commitOnce` from `apps/server/src/lib/commit-record.ts`, so a double click or a retry after a lost answer gets the first send's answer for 10 minutes. A create that uses up its source, as an Order Merge does, needs none, because its repeat answers 404.
- Claim the commit id before any other lock. A repeat then waits there and holds nothing.
- Name the operation, so an id used for one create cannot answer another. An id reused with other choices answers 409.
- A repeat is a new create once what the first send made is gone, so pass `commitOnce` a check that it is still there: the List exists, or a split item is still in the Order it made. Only the server knows, so the web app never guesses.
- A request without a `commitId` writes each time, because tabs opened before a deploy send none.
- The web app sends the create through `createOnce` in `apps/web/src/data/create-once.ts`, which keeps one id for the same body until it is saved or another account signs in. The Add page keeps its own in `sessionStorage`, so a reload keeps it too.

Enforced by: `apps/server/src/boundary/twice-api.test.ts`, which sends every write route of the API twice at once and fails when a new one is missing, `apps/server/src/lib/commit-record.test.ts` and `apps/web/src/data/create-once.test.ts`.

## User deletion

A deletion of a user that fails or is cancelled leaves the account as it was, with every way to sign in, so the person can try again. Better Auth deletes the `account` rows in a statement of their own before the user row, so `USER_DELETION_PATHS` in `packages/auth/src/server.ts` names each of its routes that deletes a user, and there the hook skips that statement and the rows go with the user row, by their foreign key.

A Better Auth upgrade or plugin that adds such a route adds its path. Unlinking one account still deletes its row.

Enforced by: `apps/server/src/boundary/account-deletion.test.ts` for a person's own deletion, an admin's removal and unlinking. The Better Auth dashboard's route, the unused callback route, and a new route are judgment.

## Row ids

- Make a row's text id with `createId` from `packages/db/src/create-id.ts`, which the tables in `packages/db/src/schema/figure.ts` call by default. An id is 24 lowercase letters and digits with a letter first; links to the Add page accept nothing but lowercase letters and digits.
- Older rows hold cuid2 ids of the same shape, so compare ids only for equality and as a stable tiebreak.
- A bulk write makes thousands of ids on the server's one thread, so do not bring a hashing generator such as cuid2 back for rows.

Enforced by: `packages/db/src/create-id.test.ts` for the shape and uniqueness, and `bun run knip`, which fails on a cuid2 import in the server or `packages/db/` because neither declares it. Another generator is judgment.

## Keys over several columns

Declare a key over several columns as a `uniqueIndex`, not a composite primary key. drizzle-kit 0.31.10 reads a composite primary key's columns in no fixed order, so `db:push` can drop and re-add it, and every write that needs the key fails until push adds it back.

A table changed this way pushes from its old key with no prompt and no lost row, and a second push leaves it alone.

Enforced by: `packages/db/src/composite-keys.test.ts`, which reads every table the schema declares. The push from an old key is judgment.

## Foreign key indexes

Give every foreign key an index that starts with its columns. Without one, each deleted row it points at reads the whole table, every user's rows included, so deleting an account took longer the more the other users had saved.

A nullable key can use a partial index `WHERE <column> IS NOT NULL`, and no other condition, since the delete must find every row that points at it.

Enforced by: `packages/db/src/foreign-key-indexes.test.ts`, which pushes the schema and reads every foreign key and index from Postgres.

## Published ports

Every port a compose file publishes binds `127.0.0.1`. Docker publishes a port without an address on every network interface, past host firewalls such as ufw, and the dev Postgres and Redis have a known password or none.

`docker-compose.production.yml` publishes no port, because its proxy reaches the server over the Docker network.

Enforced by: `scripts/compose-ports.test.ts`.
