# Checks, approvals and replays

## Lint suppressions

- Every lint suppression names one rule, a reason, an expiry date and the person who approved it: `// oxlint-disable-next-line <rule> -- <why this line is safe> (until YYYY-MM-DD, approved by <name>)`.
- Fix the code. If the line must stay, ask a person to approve an exception and write it in that form.
- A suppression that names no rule, or names `require-suppression-reason` or `no-abusive-eslint-disable`, fails. An expired one fails the day after its date.

Enforced by: `myakiba/require-suppression-reason` and `scripts/lint-budget.ts` (G2).

## Running the checks

- Run the checks that `AGENTS.md` lists from the repo root.
- CI runs the same checks. Its Static checks job runs the lint and knip budgets, each as its own step, because `scripts/run-checks.ts` is not gated. Its Types, format and config job runs every other check but the tests at once through that script, which prints the command that repeats each failure. One job per test suite runs that suite, and `web`, `server` and `tooling` are split over several. Each part takes `--shard=1/2` and gets its files by the times in that suite's `slow-files.json`; a file the list lacks counts as one second, so add a file that takes longer than 2 s in CI. Bun writes the web list: run `bun test --parallel=4 --env-file=test.env --timings=test/slow-files.json --update-timings` in `apps/web` with nothing else running. One file runs on one worker, so split a file that takes much longer than the rest. The check named Validate passes only when every other job passes, both image builds included, and the steps of none took longer than its time in `scripts/job-times.json`. A new job needs a time there. The steps that `scripts/job-times.jq` names do not count: the checkout, the setup of Bun or Node and GitHub's own, because GitHub's delays decide most of their time, and the ten repeats of changed tests, because their time depends on the PR.
- After its suite, each test job runs `scripts/repeat-changed-tests.ts`. It runs each test file that the PR changes ten times, in ten fixed random orders. Up to four runs go at once, copies of one file too, so a test shares no fixed folder, port, or name in Redis or Postgres with another run of itself. A file that reads `TEST_S3_URL` runs one copy at a time, because every copy uses the same bucket. A test that fails even once fails the PR, and the output names the command that repeats that order. Fix what the test shares with another test, or what it waits for. Do not retry it.
- `bun run test` runs every package's tests and the tooling tests. `bun run test <suite>` runs one suite: `web`, `server` and `db` run the tests of `apps/web`, `apps/server` and `packages/db`, `packages` every other package's, and `tooling` the tooling tests. The web and tooling suites need no `TEST_*` variables. Tests need `TEST_DATABASE_URL` and `TEST_REDIS_URL`; database tests create and drop their own database, and the server's also turn triggers off for some rows, so the user in the URL must be a superuser. The first test file to run fills a template, `test_template_<kind>_<hash>`, and the rest copy it; the last one to finish drops it. A killed run leaves it until the next run of the same code on the same database.
- A tooling test may take 30 s, not the 5 s Bun allows by default, because the tooling tests start many programs at once and wait for each other. The root `bunfig.toml` loads `test/time-limit.ts`, which sets the limit for a `bun test` started from the repo root. Run several files with `--parallel`, or only the first gets the 30 s. It does not change the limit of any package's own tests.
- A web test full of clicks and keys calls `runOnFakeTime()` from `apps/web/test/fake-time.ts`, because each click or key waits for timers that take longer than its work. Let time pass there with `elapse`, never `Bun.sleep`, and use `elapseDuring` for a refetch the test awaits. After each `waitFor`, `findBy` and user-event call it lets 50 ms pass, so check that something did not happen after one of those, or after an `elapse`. After `act`, `fireEvent` or a plain promise no time has passed, and the check cannot fail. A test that must see a state shorter than 50 ms records it as it happens, as `apps/web/test/order-edits.tsx` does.
- `TEST_S3_URL` names an S3-compatible bucket, such as MinIO's, for `pictures:reconcile`'s tests; without it they skip outside CI and fail in CI.
- CI sets `TEST_WORKERS` to run that many test files at once, against a Postgres that skips disk flushes. Without it `server` runs four files at a time and `db` three, and each package in `packages` runs one. A test file's admin pool opens one connection, and a hook that drops a database gets 60 seconds, because a drop is slow on a disk that flushes.

## API answers and load

CI builds a pull request and its base and asks both the same 19,503 questions, as the signed-in user, as another user, without a session and with bad input. Three `API answers and load` jobs run at once. Each asks all of the questions, fails when an answer changes, and then sends one of the three rounds of load. The base runs twice and the pull request once, each with a copy of the database of its own. They get the same load in turn, 100 requests a second for 30 seconds, so each request meets the same other requests on every server.

The `API answers and p99` job takes the median of the three rounds. It fails when the p99 of all requests gets worse by a tenth, or an endpoint's p95 and p99 both get worse by a quarter, by at least 2 ms and by more than the noise. With 3 ms added to every answer of the pull request, it failed as it should.

The jobs stop early when nothing they run can differ. That takes the same bundle of the server, of the schema push and of the load test on both sides, and no other difference in a file that could reach the job another way. [scripts/perf/same-server.ts](../../scripts/perf/same-server.ts) decides it.

You need Docker. `bun scripts/perf.ts ci <checkout of the base>` does the work of all four jobs on your machine. The top of [scripts/perf.ts](../../scripts/perf.ts) lists the other commands.

## Gated tooling

- A commit that raises a budget or changes the gated tooling needs a `Lint-Budget-Approved-By: <approver>` Git trailer.
- Gated are any oxlint config or ignore file, `tools/oxlint/` apart from a lowered budget, `patches/`, `knip.json`, `pnpm-workspace.yaml`, `scripts/lint-budget.ts`, `scripts/knip-budget.ts`, the `knip` and `workspaces` keys of `package.json`, and the oxlint, oxlint-tsgolint, ultracite and oxc-parser versions, overrides, resolutions and patched dependencies in `package.json` and `bun.lock`.
- A merge needs the trailer for its own conflict edits. Merge one branch at a time, because the scripts cannot see an edit made inside a merge of three or more.
- Get the approval before you write the trailer, and write it in the approver's words. A person approves with their name. A program root that countersigns under the operator's grant writes `Lint-Budget-Approved-By: root (<what it approved and why>)`.
- The scripts check only that a trailer is there, so treat every gated change as one a person must review.

## Replays

- A behavior fix starts with a test that fails on the bug. Add the fix to `scripts/replays.json` so the replay proves the test fails before the fix and passes after it.
- A test entry may set `testAt` to a Git revision to take that revision's test file and harness on both sides. A pinned entry requires every `fixed` test name, or its `headTestNames` list, to pass at HEAD. Without `testAt`, the replay uses the working copy, and the entry may go once its PR has merged, since no check reads it.
- HEAD, the parent and the fix run at the same time, HEAD in this checkout and each other run in a temporary worktree of its own, with at most 3 test runs at once. Two runs never share a checkout, and the reports keep the order of the entries. Runs at the same time can push a test past a time limit, so a mismatch is judged again with nothing else running, and only that verdict is reported. A replay unregisters its worktrees before it exits, and a process of its own deletes their files after that.
- WORKTREE replays snapshot tracked and untracked changes into a throwaway commit without changing the index, then replay it against `base` in a temporary checkout. The snapshot keeps the index's assume-unchanged and skip-worktree flags, so changes to those files are left out.

Enforced by: judgment, plus `scripts/replay.ts`, `scripts/replays.json`, `scripts/replay.test.ts`, `scripts/replay-config.test.ts` and `scripts/worktree-snapshot.test.ts` (G1).

## Browser tests

A browser check that launches many pages takes its `test` from `testIn` in `apps/web/e2e/browser-test.ts`, which runs four tests of a file at once, each with a browser that no other running test shares.

A test that fails or passes its time limit closes its browser and frees its place, so no other test waits for it or gets its browser. Give a test that misses more often beside others `alone: true`.

Enforced by: `apps/web/test/browser-lanes.test.ts` for the places, the browsers and the failures. Which checks use it is judgment.

## Which browser check to run

CI runs no browser check.

After a change to layout, scrolling, dragging, popups, focus or stylesheets, run `bun run e2e` in `apps/web`. After a change to the extension's Pick or page bridge, run it in `apps/extension`.

Enforced by: judgment: `apps/web/e2e/ordered-list.e2e.test.ts` covers long lists, masonry and Back, `apps/web/e2e/manual-order.e2e.test.ts` dragging rows and tiles, clicks across a table row's buttons, and tables on a wide window, `apps/web/e2e/board.e2e.test.ts` the Dashboard board at 360 px, `apps/web/e2e/layout-shift.e2e.test.ts` the Dashboard's tabs, which must not move the page, `apps/web/e2e/focus-rings.e2e.test.ts` clipped focus rings and the List form under a long description, `apps/web/e2e/calendar-days.e2e.test.ts` how a date popup draws its days, `apps/web/e2e/text-edges.e2e.test.ts` table text that lines up with its header and stays in place when a cell opens, and clicks around the action bar's close button, `apps/web/e2e/late-stylesheet.e2e.test.ts` stylesheets that load late, `apps/web/e2e/small-screens.e2e.test.ts` pages, forms, popups and field sizes on phones and tablets under touch, `apps/web/e2e/loading-sign.e2e.test.ts` the loading sign of a cold visit, `apps/web/e2e/scroll-fade.e2e.test.ts` fades in Firefox, `apps/web/e2e/dead-gaps.e2e.test.ts` clicks in the gap between two links, tabs or toggles of one list, and `apps/extension/e2e/mfc-pick.e2e.test.ts` the Pick on an MFC page.

## Adding a rule

- A PR that adds a check adds a row to the table in `AGENTS.md` only when the check's own message does not name the fix, or when the rule reaches further than the check.
- The row holds what the message leaves out.
- Name each check in backticks: a file path, a directory path ending in `/`, a lint rule id as written in `oxlint.config.ts` (top level or an override), a compiler flag set in the base tsconfig, or `bun run <script>`. Start the cell with `judgment` when no check exists.
- Write the row in one to three short sentences that say what to do and what breaks otherwise. Put longer detail in a section here in `docs/rules/`, and end the rule with a "Read first" link to it. A line that starts with "Enforced by:" in a section names checks the same way the table does.
- A row and its section state one rule, so change both in the same commit.

Enforced by: `scripts/check-rule-table.ts`, which checks that every named check exists and is on, that every link in `AGENTS.md` and `docs/rules/` leads to a file and a heading, that a section names every check its row names, and that `AGENTS.md` fits in the 32,768 bytes Codex reads. That a row says what breaks, and that it agrees with its section, are judgment.
