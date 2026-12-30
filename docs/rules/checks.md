# Checks, approvals and replays

## Lint suppressions

- Every lint suppression names one rule, a reason, an expiry date and the person who approved it: `// oxlint-disable-next-line <rule> -- <why this line is safe> (until YYYY-MM-DD, approved by <name>)`.
- Fix the code. If the line must stay, ask a person to approve an exception and write it in that form.
- A suppression that names no rule, or names `require-suppression-reason` or `no-abusive-eslint-disable`, fails. An expired one fails the day after its date.

Enforced by: `myakiba/require-suppression-reason` and `scripts/lint-budget.ts` (G2).

## Running the checks

- Run the checks that `AGENTS.md` lists from the repo root.
- CI runs the same checks. Its Static checks job runs every check but the tests, each as its own step, and one job per test suite runs that suite. The check named Validate passes only when all of those jobs pass.
- `bun run test` runs every package's tests and the tooling tests. `bun run test <suite>` runs one suite: `web`, `server` and `db` run the tests of `apps/web`, `apps/server` and `packages/db`, `packages` every other package's, `tooling` the tooling tests, and `browser` the browser checks CI runs. `bun run test` alone leaves out `browser`, which needs `bunx playwright install --only-shell chromium` in `apps/web` once. The web and tooling suites need no `TEST_*` variables. Tests need `TEST_DATABASE_URL` and `TEST_REDIS_URL`; database tests create and drop their own database.
- `TEST_S3_URL` names an S3-compatible bucket, such as MinIO's, for `pictures:reconcile`'s tests; without it they skip outside CI and fail in CI.
- CI sets `TEST_WORKERS` to run that many test files at once, against a Postgres that skips disk flushes. Without it `server` runs four files at a time and `db` three, and each package in `packages` runs one. A test file's admin pool opens one connection, and a hook that drops a database gets 60 seconds, because a drop is slow on a disk that flushes.

## Gated tooling

- A commit that raises a budget or changes the gated tooling needs a `Lint-Budget-Approved-By: <approver>` Git trailer.
- Gated are any oxlint config or ignore file, `tools/oxlint/` apart from a lowered budget, `patches/`, `knip.json`, `pnpm-workspace.yaml`, `scripts/lint-budget.ts`, `scripts/knip-budget.ts`, the `knip` and `workspaces` keys of `package.json`, and the oxlint, oxlint-tsgolint, ultracite and oxc-parser versions, overrides, resolutions and patched dependencies in `package.json` and `bun.lock`.
- A merge needs the trailer for its own conflict edits. Merge one branch at a time, because the scripts cannot see an edit made inside a merge of three or more.
- Get the approval before you write the trailer, and write it in the approver's words. A person approves with their name. A program root that countersigns under the operator's grant writes `Lint-Budget-Approved-By: root (<what it approved and why>)`.
- The scripts check only that a trailer is there, so treat every gated change as one a person must review.

## Replays

- A behavior fix starts with a test that fails on the bug. Add the fix to `scripts/replays.json` so the replay proves the test fails before the fix and passes after it.
- A test entry may set `testAt` to a Git revision to take that revision's test file and harness on both sides. A pinned entry requires every `fixed` test name, or its `headTestNames` list, to pass at HEAD. Without `testAt`, the replay uses the working copy, and the entry may go once its PR has merged, since no check reads it.
- `bugs/` holds a second kind of replay: patches that bring old bugs back into today's code, run once a week. Use it for a fix this replay cannot run, such as one a browser check or a script's test finds. [BUGS.md](../../BUGS.md) says how to add one.
- HEAD, the parent and the fix run at the same time, HEAD in this checkout and each other run in a temporary worktree of its own, with at most 3 test runs at once. Two runs never share a checkout, and the reports keep the order of the entries. Runs at the same time can push a test past a time limit, so a mismatch is judged again with nothing else running, and only that verdict is reported. A replay unregisters its worktrees before it exits, and a process of its own deletes their files after that.
- WORKTREE replays snapshot tracked and untracked changes into a throwaway commit without changing the index, then replay it against `base` in a temporary checkout. The snapshot keeps the index's assume-unchanged and skip-worktree flags, so changes to those files are left out.

Enforced by: judgment, plus `scripts/replay.ts`, `scripts/replays.json`, `scripts/replay.test.ts`, `scripts/replay-config.test.ts` and `scripts/worktree-snapshot.test.ts` (G1).

## Browser tests

A browser check that launches many pages takes its `test` from `testIn` in `apps/web/e2e/browser-test.ts`, which runs four tests of a file at once unless it asks for another number of `lanes`, each with a browser that no other running test shares.

A test that fails or passes its time limit closes its browser and frees its place, so no other test waits for it or gets its browser. Give a test that misses more often beside others `alone: true`.

Enforced by: `apps/web/test/browser-lanes.test.ts` for the places, the browsers and the failures. Which checks use it is judgment.

## Which browser check to run

CI runs one browser check, `bun run test browser`: `apps/web/e2e/page-audit.e2e.test.ts`. It loads every page of the built app on made-up data, once, and looks at it as a dark phone and as a light desktop. The others take too long for CI.

At each width it holds the answers back and lets them go, selects a row, drags a tile, and opens one of each kind of menu and dialog. On the desktop it opens the tooltips too. It goes red when:

- something that was on the page while it loaded moves,
- text is hard to read on the surface it lies on but not on the page, or has a hue its own tint does not have,
- the page scrolls sideways, or a control is cut off by the box it is in,
- pictures of one stack, or the same part of two rows of a table, do not line up,
- a corner does not follow the corner of the box around it,
- a control looks the same with the focus as without it,
- a field's suggestions lie over a button of its own panel, a drag shows its line on the wrong side, or a card held at the side of the board skips a column,
- the browser or React reports an error.

A new page needs an entry in its `PLACES`, and a new kind of data an answer in `apps/web/e2e/page-audit/backend.ts`. Each rule is one function in `apps/web/e2e/page-audit/rules.ts`. When a rule is wrong about a page, fix the rule for every page instead of naming that page in it.

After a change to layout, scrolling, dragging, popups, focus or stylesheets, run `bun run e2e` in `apps/web`. After a change to the extension's Pick or page bridge, run it in `apps/extension`.

Enforced by: `apps/web/e2e/page-audit.e2e.test.ts` for what it looks at. Running the others is judgment: `apps/web/e2e/ordered-list.e2e.test.ts` covers long lists, masonry and Back, `apps/web/e2e/manual-order.e2e.test.ts` dragging rows and tiles, clicks across a table row's buttons, and tables on a wide window, `apps/web/e2e/board.e2e.test.ts` the Dashboard board at 360 px, `apps/web/e2e/layout-shift.e2e.test.ts` the Dashboard's tabs, which must not move the page, `apps/web/e2e/focus-rings.e2e.test.ts` clipped focus rings and the List form under a long description, `apps/web/e2e/text-edges.e2e.test.ts` table text that lines up with its header and stays in place when a cell opens, and clicks around the action bar's close button, `apps/web/e2e/late-stylesheet.e2e.test.ts` stylesheets that load late, `apps/web/e2e/small-screens.e2e.test.ts` pages, forms, popups and field sizes on phones and tablets under touch, `apps/web/e2e/loading-sign.e2e.test.ts` the loading sign of a cold visit, `apps/web/e2e/scroll-fade.e2e.test.ts` fades in Firefox, `apps/web/e2e/dead-gaps.e2e.test.ts` clicks in the gap between two links, tabs or toggles of one list, and `apps/extension/e2e/mfc-pick.e2e.test.ts` the Pick on an MFC page.

## Adding a rule

- A PR that adds a check adds a row to the table in `AGENTS.md` only when the check's own message does not name the fix, or when the rule reaches further than the check.
- The row holds what the message leaves out.
- Name each check in backticks: a file path, a directory path ending in `/`, a lint rule id as written in `oxlint.config.ts` (top level or an override), a compiler flag set in the base tsconfig, or `bun run <script>`. Start the cell with `judgment` when no check exists.
- Write the row in one to three short sentences that say what to do and what breaks otherwise. Put longer detail in a section here in `docs/rules/`, and end the rule with a "Read first" link to it. A line that starts with "Enforced by:" in a section names checks the same way the table does.
- A row and its section state one rule, so change both in the same commit.

Enforced by: `scripts/check-rule-table.ts`, which checks that every named check exists and is on, that every link in `AGENTS.md` and `docs/rules/` leads to a file and a heading, that a section names every check its row names, and that `AGENTS.md` fits in the 32,768 bytes Codex reads. That a row says what breaks, and that it agrees with its section, are judgment.
