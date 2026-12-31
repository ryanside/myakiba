# Performance

The website's Lighthouse scores come first, then the API's response times.

## Lighthouse Performance log

Goal: a median Performance score of 100 on mobile and desktop, with nothing visible changed.

### Baseline, commit 0fbc67fab

Lighthouse 13.9.1, headless Chrome, Apple M3 Pro. The production server image serves a production build behind a
local proxy that adds what Cloudflare adds: HTTP/2, Brotli for HTML and gzip for assets. Chrome maps `myakiba.app`
to it, so the page sees its real origin. Medians of 3 runs, with the range in brackets. Times in ms.

| Page         | Form    | Score         | FCP  | LCP  | TBT | CLS |
| ------------ | ------- | ------------- | ---- | ---- | --- | --- |
| `/`          | mobile  | 90 [89-90]    | 1102 | 3676 | 9   | 0   |
| `/`          | desktop | 100 [100-100] | 303  | 702  | 0   | 0   |
| `/login`     | mobile  | 98 [95-100]   | 1873 | 1873 | 79  | 0   |
| `/signup`    | mobile  | 98 [96-98]    | 1887 | 1887 | 77  | 0   |
| `/privacy`   | mobile  | 98 [98-98]    | 1863 | 1863 | 41  | 0   |
| `/changelog` | mobile  | 80 [76-92]    | 1860 | 3798 | 42  | 0   |

Live `https://myakiba.app/` on mobile, same commit: 95, 85, 85, with an LCP of 2959, 4266 and 4327.

Accessibility, Best Practices and SEO are 100 on every page, mobile and desktop, except Accessibility on `/login`
and `/signup`, which is 98.

### Design check

22 screenshots of the public pages, in both themes at 390 and 1440 px, were taken before the first change and compared
after each one. They fix the clock and ask for reduced motion, so the demos and the shelf stand still. They leave out
the frame of the sign-in check on `/login` and `/signup`. The entrance animation is compared frame by frame instead.
The screenshots are not in the repo, because they match only on the Mac that took them.

### What applies from the docs

- Chrome leaves an element with an opacity of 0 out of LCP: <https://web.dev/articles/lcp#what-elements-are-considered>.
- The app is built with Vite 8 and React 19, and `apps/web/scripts/prerender.ts` writes the homepage's HTML. Vite has no option for the
  order in which that page asks for its files, so the order is set in `apps/web/scripts/prerender/scripts.ts`.

### Log

Mobile medians. Each comparison alternated its builds, and each run waited for an idle CPU.

| Change                                                  | Before        | After                            | Verdict              |
| ------------------------------------------------------- | ------------- | -------------------------------- | -------------------- |
| Start the hero's entrance at an opacity of 0.01         | 89, LCP 3705  | 98, LCP 2404 (3 runs)            | kept                 |
| Ask for code two frames after the pictures load         | 98            | 98 [97-100], LCP 2402 (5 runs)   | replaced by the next |
| Ask for code two frames after the browser's first paint | 98, LCP 2402  | 100 [100-100], LCP 1352 (5 runs) | kept                 |
| Ask for the shelf's picture from the head               | 100, LCP 1352 | 100, LCP 1351 (5 runs)           | reverted, no gain    |
| Send the changelog's cover as WebP, 533 KB to 73 KB     | 88, LCP 3701  | 96, LCP 2578 (3 runs)            | kept                 |

Without the opacity change the final build scores 90 [89-90], so the homepage needs both.

### Summary

Measured again on 2026-12-27 with the work rebased on `ca5a53e48`. Medians of 3 alternating runs, and every run gave the
same score.

| Page         | Form    | Before       | After         |
| ------------ | ------- | ------------ | ------------- |
| `/`          | mobile  | 90, LCP 3677 | 100, LCP 1352 |
| `/`          | desktop | 100, LCP 703 | 100, LCP 521  |
| `/changelog` | mobile  | 88, LCP 3778 | 95, LCP 2656  |
| `/changelog` | desktop | 100, LCP 732 | 100, LCP 549  |

- The opacity change corrects the measurement. The hero showed just as early before it. No pixel of the entrance
  differs by more than 3 of 255 levels, in 8 moments, 2 widths and both themes.
- React takes the homepage over 45 to 80 ms later on this Mac: 141 to 187 ms in Chromium, 239 to 291 ms in Firefox and
  487 to 565 ms in WebKit.
- All 22 screenshots match. Accessibility, Best Practices and SEO are still 100 on `/` and `/changelog`.

### Open blockers

`/login`, `/signup` and `/privacy` score 98 on mobile, and `/changelog` 95. They paint only after about 450 KB of
code, styles and fonts, near 1.9 s. Prerendering them as the homepage is would fix that, and is a decision for the
owner. Fewer font bytes would help a little.

## API performance

In December 2026 six changes to the API's queries cut the p99 of all endpoints together by about two thirds. No answer changed. This part holds the measurements, what failed, and what is waiting for a decision.

### Before and after

The load test sends 100 requests a second over 45 GET endpoints, 200 paths each, to a production build on a GitHub `ubuntu-24.04-arm` runner. The data is 413 made-up collectors. The largest three own 6,000 items each. "Alone" gives each endpoint a turn of its own at 50 requests a second.

Times are milliseconds. No request failed. Each "before" cell gives two servers of the same build, and the gap between them is the noise.

| All endpoints      | p50 before | p50 after | p95 before  | p95 after | p99 before  | p99 after |
| ------------------ | ---------- | --------- | ----------- | --------- | ----------- | --------- |
| Together, runner A | 3.0 / 3.1  | 2.8       | 11.9 / 11.9 | 10.1      | 59.0 / 59.3 | 19.5      |
| Together, runner B | 1.5 / 1.5  | 1.5       | 7.1 / 7.2   | 6.7       | 36.9 / 35.8 | 12.6      |
| Alone, runner A    | 2.8 / 2.8  | 2.7       | 11.1 / 10.7 | 9.7       | 56.5 / 55.6 | 17.7      |
| Alone, runner B    | 1.5 / 1.5  | 1.4       | 6.8 / 6.8   | 6.1       | 34.7 / 35.1 | 11.9      |

These endpoints changed by more than the noise on runner A when each ran alone.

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

The p50 of `/api/item/:id/orders` and `/api/item/:id/collection` fell from about 3.8 to 2.1. On runner A, with all endpoints together, the p99 of `search/items`, `lists/:id/members`, `calendar` for Orders and `trash` rose by 2 to 4 ms, more than the noise. None of them rose by more than 0.4 ms alone, so a few slow requests explain it. One endpoint gets only about 70 requests a round.

The full tables are in [the timing run's log](https://github.com/ryanside/myakiba/actions/runs/52089593789). That run left out 200 of the 9,000 paths when it sent them together. The load test now sends them all.

### Where the time went

Nearly all of the slow requests' time was one Postgres query. Two causes explain it.

- A join on an id alone let Postgres read every user's rows. It hashed all 15,400 Orders or all 100,000 Items to answer one collector.
- After five runs on a connection, Postgres may keep one plan for every collector. That plan suits an average collection of about 190 items and is slow for one of 6,000.

These were not causes: just-in-time compilation, which ran in one traced plan, and waiting for a database connection, which cost at most 1 ms beside three slow queries.

### What was kept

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

The times in this table and in "What failed" come from an earlier version of the load test, which sent only a third of the paths. The rows ran on runners of different speeds, so compare "before" with "after" in one row and nothing else.

### What failed

- **Ordering the entry search by an expression.** It cut one search from 65,122 pages to 125 on a new connection. A connection in use already had the good plan, so p99 went from 7.8 to 7.5, within the noise. Reverted.
- **A custom plan for every statement**, with `plan_cache_mode=force_custom_plan`. The dashboard's p99 halved, but `search/items` went from 20.8 / 38.9 to 58.1, `search/command` from 12.7 to 24.5, and the p50 of all endpoints from 2.6 to 3.3. Not shipped for every statement. [The second round](#a-second-round-after-the-first-shipped) gave it to four reads.
- **Filtering the Calendar's releases by owner or by the collector's own releases.** Neither read fewer pages.
- **Timing on a busy laptop.** The same build differed from itself by 28% to 130%. Every API time here comes from GitHub's runners.

### Before you deploy

The new joins assume that a Collection Item and its Order belong to one user. A database trigger has rejected anything else since it was added, but nothing checked the rows that were already there. For such a row the old code showed another user's Order, and the new code does not. This query must answer 0:

```sql
SELECT count(*) FROM collection c JOIN "order" o ON o.id = c.order_id WHERE c.user_id <> o.user_id;
```

### A second round, after the first shipped

Four larger changes were tried next. One was kept. Each timed run used three runners and five rounds, with all endpoints together, and none of the 19,503 answers changed.

**Kept: a plan per call for four reads.** Postgres now plans these reads again for each collector, in a small connection pool of their own. Times are p99 in milliseconds, on the build that was live and on the new one.

| Endpoint                      | Runner 1            | Runner 2             | Runner 3            |
| ----------------------------- | ------------------- | -------------------- | ------------------- |
| `GET /api/analytics/:section` | 70.6 / 50.5 to 27.2 | 110.6 / 61.0 to 42.3 | 78.0 / 61.7 to 42.0 |
| `GET /api/analytics`          | 41.5 / 42.6 to 33.2 | 59.2 / 59.0 to 45.7  | 59.2 / 59.7 to 45.9 |
| `GET /api/dashboard`          | 21.7 / 21.4 to 11.4 | 33.4 / 31.0 to 17.0  | 34.1 / 33.9 to 16.5 |
| `GET /api/vocabulary`         | 17.2 / 16.2 to 7.6  | 24.9 / 25.6 to 10.9  | 24.0 / 25.2 to 11.3 |
| All endpoints                 | 13.7 / 13.4 to 12.1 | 19.9 / 19.2 to 17.7  | 19.0 / 18.6 to 17.2 |

- The section's p99 differed a lot between two servers of the same build. Its p95 is steadier, and it fell from about 58 to 25 ms on runners 2 and 3 and from 38 to 17 on runner 1.
- It costs planning time on every call. The median of `GET /api/analytics` rose by 0.3 to 0.5 ms and the dashboard's by 0.2 to 0.4 ms. By the strict rule that nothing may get worse, those two are a trade and not a free gain.
- The p99 of `GET /api/analytics/:section/items` was 0.7 to 1.4 ms above the slower old server on each runner. An earlier run of nearly the same code did not show it, so it may be noise.
- Each server process can hold 17 database connections in place of 10.
- A connection pooler such as PgBouncer may refuse the setting. Nothing here uses one. The health check asks both pools, so a server that cannot open the second one is never ready.
- The Calendar's items were tried too. Their p99 fell, but their p95 rose from about 9 to 13 ms, so they keep the old plan.

**Rejected: a covering index on `collection`.** It cut the pages a section reads, but its p99 did not improve by more than the noise on any runner, and the median of `GET /api/analytics/:section/relationships` rose by 0.7 ms.

**Not built: a table of each collector's entry counts.** One trial by hand on a laptop put the overview's main read at about 9 ms against 22 to 30, and an edit of 500 items at about a third longer. These are rough. One Order can touch 1,135 counts. Every write to Collection Items, Orders and entry links would have to keep the counts right, and take its locks in the order the other writes do. That is a high price for a delay only the largest collectors see.

**Not built: a Redis cache per user.** This was judged on its design and not timed. An answer must never be old, so each write would have to mark the cache out of date in the same transaction, and a write that forgot would show wrong numbers. The four reads above got faster without that risk.

Look at the last two again when real collectors own thousands of items and the Analytics page is slow for them.

### Waiting for a decision

None of these was approved, so none was made. The gains are guesses.

1. **HTTP/3 and TLS 1.3 session resumption at the edge.** The server's times stay the same. A new connection saves one or two round trips. Measure real users first.
2. **Run the API nearer to users, or add read replicas.** This helps only users far from the server, and nothing here measured where they are.
3. **Load shedding, hedged requests and spare capacity.** Expect no gain at 100 requests a second, where nothing waited.

An edge or shared public cache does not apply, because every endpoint in the test answers for one signed-in user.

### API changes worth making

These change answers, so none was made.

- Page `GET /api/collection/ids` and `GET /api/orders/ids`. They return every match, up to 6,000 ids for the largest collectors.
- Split `GET /api/analytics` by category. A page could then show the first leaderboards before the slowest are ready.
- Make the total count of `GET /api/search/items` optional. The count makes Postgres rank every match before it returns the first page.

### Run it yourself

CI builds a pull request and its base and asks both the same 19,503 questions, as the signed-in user, as another user, without a session and with bad input. Three `API answers and load` jobs run at once. Each asks all of the questions, fails when an answer changes, and then sends one of the three rounds of load. The base runs twice and the pull request once, each with a copy of the database of its own. They get the same load in turn, 100 requests a second for 30 seconds, so each request meets the same other requests on every server.

The `API answers and p99` job takes the median of the three rounds. It fails when the p99 of all requests gets worse by a tenth, or an endpoint's p95 and p99 both get worse by a quarter, by at least 2 ms and by more than the noise. With 3 ms added to every answer of the pull request, it failed as it should.

The jobs stop early when nothing they run can differ. That takes the same bundle of the server, of the schema push and of the load test on both sides, and no other difference in a file that could reach the job another way. [scripts/perf/same-server.ts](scripts/perf/same-server.ts) decides it.

You need Docker. `bun scripts/perf.ts ci <checkout of the base>` does the work of all four jobs on your machine. The top of [scripts/perf.ts](scripts/perf.ts) lists the other commands.
