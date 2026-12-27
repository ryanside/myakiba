# API performance

In December 2026 six changes to the API's queries cut the p99 of all endpoints together by about two thirds. No answer changed. This page holds the measurements, what failed, and what is waiting for a decision.

## Before and after

The load test sends 100 requests a second over 45 GET endpoints, 200 paths each, to a production build on a GitHub `ubuntu-24.04-arm` runner. The data is 413 made-up collectors. The largest three own 6,000 items each. "Alone" gives each endpoint a turn of its own at 50 requests a second.

Times are milliseconds. No request failed. Each "before" cell gives two servers of the same build, and the gap between them is the noise.

| All endpoints      | p50 before | p50 after | p95 before  | p95 after | p99 before  | p99 after |
| ------------------ | ---------- | --------- | ----------- | --------- | ----------- | --------- |
| Together, runner A | 3.0 / 3.1  | 2.8       | 11.9 / 11.9 | 10.1      | 59.0 / 59.3 | 19.5      |
| Together, runner B | 1.5 / 1.5  | 1.5       | 7.1 / 7.2   | 6.7       | 36.9 / 35.8 | 12.6      |
| Alone, runner A    | 2.8 / 2.8  | 2.7       | 11.1 / 10.7 | 9.7       | 56.5 / 55.6 | 17.7      |
| Alone, runner B    | 1.5 / 1.5  | 1.4       | 6.8 / 6.8   | 6.1       | 34.7 / 35.1 | 11.9      |

These endpoints changed by more than the noise in the runs on runner A.

| Endpoint                                    | p99 before, together | after | p99 before, alone | after |
| ------------------------------------------- | -------------------- | ----- | ----------------- | ----- |
| `GET /api/analytics/:section`               | 236.9 / 236.8        | 78.4  | 236.1 / 230.3     | 63.2  |
| `GET /api/analytics`                        | 203.0 / 209.3        | 61.5  | 195.6 / 187.1     | 52.0  |
| `GET /api/search/entries/suggested`         | 192.9 / 191.6        | 45.7  | 184.9 / 179.9     | 35.3  |
| `GET /api/analytics/:section/relationships` | 40.5 / 55.1          | 22.5  | 53.0 / 52.9       | 18.9  |
| `GET /api/collection/ids`                   | 31.7 / 31.0          | 20.8  | 28.5 / 26.2       | 20.8  |
| `GET /api/orders/ids`                       | 23.5 / 23.4          | 15.7  | 20.1 / 19.5       | 18.6  |
| `GET /api/analytics/:section/items`         | 10.3 / 22.2          | 5.7   | 9.9 / 9.6         | 5.7   |

One median got slower. On runner B the p50 of `GET /api/collection/ids` went from 3.2 / 3.1 to 3.6, and on runner A from 5.2 / 5.7 to 5.9. Its p95 and p99 fell on both.

The p50 of `/api/item/:id/orders` and `/api/item/:id/collection` fell from about 3.8 to 2.1. The other endpoints stayed within a few milliseconds. The full tables are in the CI job's log.

## Where the time went

Nearly all of the slow requests' time was one Postgres query. Two causes explain it.

- A join on an id alone let Postgres read every user's rows. It hashed all 15,400 Orders or all 100,000 Items to answer one collector.
- After five runs on a connection, Postgres may keep one plan for every collector. That plan suits an average collection of about 190 items and is slow for one of 6,000.

These were not causes: just-in-time compilation, which ran in one traced plan, and waiting for a database connection, which cost at most 1 ms beside three slow queries.

## What was kept

Each change was timed against the commit before it. The expected gain comes from running the query by itself on the largest collector, before the timed run.

| Change                                                        | Expected                   | p99 before                 | p99 after |
| ------------------------------------------------------------- | -------------------------- | -------------------------- | --------- |
| Join Orders and their items on their owner too                | 20% to 80% fewer rows read | `orders/ids` 25.4          | 18.1      |
| Join Collection Items and their Items on their owner too      | 88% fewer rows read        | `collection/ids` 33.3      | 20.2      |
| Count entry links before reading the entries, in the overview | 4.4 times faster           | `analytics` 110.9          | 38.8      |
| The same for suggested entries                                | 2.2 times faster           | `entries/suggested` 65.8   | 18.3      |
| Read a section's links once                                   | 2 times faster             | `analytics/:section` 224.7 | 145.9     |
| Compute a section's totals once                               | 19 times faster            | `analytics/:section` 145.6 | 58.1      |

The last one missed its estimate by the most. The largest collectors' query stopped being the slowest, and another query took its place.

The times in this table and in every section below come from an earlier version of the load test, which sent only a third of the paths. Compare them with each other, not with the tables above.

## What failed

- **Ordering the entry search by an expression.** It cut one search from 65,122 pages to 125 on a new connection. A connection in use already had the good plan, so p99 went from 7.8 to 7.5, within the noise. Reverted.
- **A custom plan for every statement**, with `plan_cache_mode=force_custom_plan`. The dashboard's p99 halved, but `search/items` went from 20.8 to 58.1, `search/command` from 12.7 to 24.5, and the p50 of all endpoints from 2.6 to 3.3. Not shipped.
- **Filtering the Calendar's releases by owner or by the collector's own releases.** Neither read fewer pages.
- **Timing on a busy laptop.** The same build differed from itself by 28% to 130%. Every time on this page comes from GitHub's runners.

## Before you deploy

The new joins assume that a Collection Item and its Order belong to one user. A database trigger has rejected anything else since it was added, but nothing checked the rows that were already there. For such a row the old code showed another user's Order, and the new code does not. This query must answer 0:

```sql
SELECT count(*) FROM collection c JOIN "order" o ON o.id = c.order_id WHERE c.user_id <> o.user_id;
```

## Waiting for a decision

No structural change was approved in advance, so none was made. They are ranked by expected gain. The estimates are guesses unless they say measured.

1. **Cache the overview, the sections, the dashboard and the vocabulary per user in Redis, and clear them on each write.** A hit should take 3 to 5 ms at p99, against 25 to 80. Every write to Collection Items, Orders, Items and entries must clear it, and one that forgets shows old numbers.
2. **Keep each collector's entry counts in a table.** The overview and suggested entries should fall from 60 and 45 to about 10. It needs a migration and work on every write.
3. **Give a few reads a second connection pool with custom plans.** Measured with the setting on for everything: the dashboard went from 36.4 to 17.9, `vocabulary` from 24.7 to 10.5, `calendar` from 23.6 to 17.7 and `expenses/orders` from 22.1 to 9.0. A second pool would spare the searches that got slower. A connection pooler such as PgBouncer may refuse the setting.
4. **Add a covering index on `collection`** for Owned items, with the item, Order and price. Measured on the largest collector: a section reads 15,824 pages in place of 51,019. Expect less than 10 ms on that endpoint. It needs a migration.
5. **HTTP/3 and TLS 1.3 session resumption at the edge.** The server's times stay the same. A new connection saves one or two round trips. Measure real users first.
6. **Run the API nearer to users, or add read replicas.** This helps only users far from the server, and nothing here measured where they are.
7. **Load shedding, hedged requests and spare capacity.** Expect no gain at 100 requests a second, where nothing waited.

An edge or shared public cache does not apply, because every endpoint in the test answers for one signed-in user.

## API changes worth making

These change answers, so none was made.

- Page `GET /api/collection/ids` and `GET /api/orders/ids`. They return every match, up to 6,000 ids for the largest collectors.
- Split `GET /api/analytics` by category. A page could then show the first leaderboards before the slowest are ready.
- Make the total count of `GET /api/search/items` optional. The count makes Postgres rank every match before it returns the first page.

## Run it yourself

The `API answers and p99` job in CI builds a pull request and its base and asks both the same 19,503 questions, as the signed-in user, as another user, without a session and with bad input. It fails when an answer changes. It also fails when the p99 of all requests gets worse by a tenth, or an endpoint's p95 and p99 both get worse by a quarter, by at least 2 ms and by more than the noise. Run in reverse, with these changes undone, it failed as it should.

You need Docker. `bun scripts/perf.ts ci <checkout of the base>` runs the same job on your machine. The top of [scripts/perf.ts](scripts/perf.ts) lists the other commands.
