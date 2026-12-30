# Old bugs, put back

`bugs/` holds bugs this repo once had and fixed. A script puts them back into today's code, one at a time, and looks whether CI's checks go red. It answers one question: if somebody brings a bug like this in again, does CI stop it?

Each bug is two files. `bugs/<id>.patch` brings it back. `bugs/<id>.json` says what broke for people, which mistake caused it, and which check caught it.

## Results

|                                       | Before           | After                  |
| ------------------------------------- | ---------------- | ---------------------- |
| Old bugs that turn CI red             | 150 of 187 (80%) | 187 of 187 (100%)      |
| Sealed bugs that turn CI red          | 46 of 59 (78%)   | 46 of 59 (78%)         |
| Good changes blocked, of the last 100 | not measured     | 2, both loosened since |

- **Before** is `c188dd4b`, the last commit before these checks. **After** is `4dc6cbb28`.
- The bugs were drawn at random from the 1,006 commits that say they fix something and change more than tests or docs. `scripts/bug-candidates.ts` draws them again.
- The sealed bugs are the newest fifth of that draw, from December 24 to 29. Whoever wrote the checks was told only how many were caught.
- **Expect the sealed number for a new bug, not the 100%.** The checks were written with the 187 in view, and they caught no sealed bug that was missed before.
- What is weak is how things look. All 42 sealed bugs that change nothing you see are caught. Of the 17 you can see, 4 are.
- A bug counts as caught only when its check is red twice with the bug and green without it.
- The 100 changes are the last ones merged before these checks. The new checks also stopped 4 of them for a real bug, and asked for an edit on 6, such as an entry in a list the failure names. The two loosenings were made with these 100 in view, so expect about 2 in 100 for new ones, not none.
- Four more entries are bugs the new checks found in the live code. They are not in the table.

## The checks this added

Each one looks for a kind of mistake across the whole repo, not for one bug.

| Mistake                                                                                                                                  | Check                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A page looks wrong in a browser: it moves while it loads, text is hard to read, something is cut off or out of line, focus does not show | `apps/web/e2e/page-audit.e2e.test.ts`                                                                                                 |
| A page breaks on what its address holds, with nothing to show, or with another clock                                                     | `apps/web/src/any-address.test.tsx`, `apps/web/src/components/every-page.test.tsx`                                                    |
| Markup a screen reader or React cannot use: a control inside a control, a control without a name, a `div` in a `p`                       | `apps/web/test/render-rules.ts`, on everything a web test renders                                                                     |
| A list row keyed by its position, so it loses its state when another goes away                                                           | `scripts/list-keys.test.ts`                                                                                                           |
| A parser that throws where nothing handles the throw                                                                                     | `scripts/throwing-parsers.test.ts`                                                                                                    |
| An error, log line or toast with nothing in it                                                                                           | `scripts/empty-messages.test.ts`                                                                                                      |
| An address or key of one deployment written into the code                                                                                | `scripts/deployment-settings.test.ts`                                                                                                 |
| A setting that holds a list, used as one value                                                                                           | `apps/server/src/boundary/web-origins.test.ts`                                                                                        |
| The server waits at start for a service that never answers                                                                               | `apps/server/src/boot-waits.test.ts`                                                                                                  |
| A browser or proxy may keep an answer it must not                                                                                        | `apps/server/src/boundary/kept-answers.test.ts`                                                                                       |
| Sign-in data stored in a second place                                                                                                    | `apps/server/src/boundary/auth-stores.test.ts`                                                                                        |
| A route that answers without `serve`                                                                                                     | `scripts/router-operations.test.ts`                                                                                                   |
| A write that is done before its page can show it                                                                                         | the type of a command in `apps/web/src/data/client.ts`: one that does not wait for its refetch must patch the cache or name the reads |
| The page shows an old copy while it loads the next                                                                                       | `apps/web/src/data/kept-reads.test.tsx`                                                                                               |
| Space between list rows that goes below zero                                                                                             | `apps/web/src/hooks/window-row-gaps.test.tsx`                                                                                         |
| One failed browser call stops the extension's whole run                                                                                  | `apps/extension/lib/fetcher-faults.test.ts`                                                                                           |
| Docker scripts that leave things behind, or take what another run uses                                                                   | `scripts/docker-runs.test.ts`                                                                                                         |
| A deploy step that calls Coolify wrongly                                                                                                 | `scripts/deploy-workflow.test.ts`                                                                                                     |
| A test file that no suite runs                                                                                                           | `scripts/test-files.test.ts`                                                                                                          |

## Run it

```sh
bun scripts/replay-bugs.ts recorded              # each bug against the check that caught it
bun scripts/replay-bugs.ts recorded 13f002c6c0be # one bug
bun scripts/replay-bugs.ts score 13f002c6c0be    # one bug against all that CI runs, to find its check
```

It needs the `TEST_*` variables of the [server and database tests](docs/rules/checks.md#running-the-checks). `.github/workflows/bug-replay.yml` runs the first command every Monday, and fails when a check no longer catches its bug.

| Verdict    | What it means                                                                           |
| ---------- | --------------------------------------------------------------------------------------- |
| `caught`   | red twice with the bug, green without it                                                |
| `missed`   | the check stayed green. Somebody weakened it, or the code it looks at moved.            |
| `stale`    | the patch no longer applies. Put the same mistake into today's code and save that diff. |
| `unproven` | the check is red without the bug too. Fix that first.                                   |

## Add a bug

1. Fix it, with a test or check that fails on it. Ask first whether a check could catch the mistake everywhere, not only here.
2. Save the reverse of the fix, without its tests, as `bugs/<first 12 letters of the commit>.patch`.
3. Copy another `.json` and write `broke` and `mistake` in plain words. Leave out `caughtBy`.
4. Run `score` on it, and record the check it names as `caughtBy`.

## Not covered

- **Most mistakes in how a page looks.** The page audit knows the kinds of visual mistake it was written for, and 13 of the 17 visible sealed bugs broke none of its rules. As a trial, the audit also took a picture at each point it looks, and the pictures were compared with those of the code without the bug. That showed 6 of the 13. It also shows every change that is meant, so it could ask a person to look, but not fail a pull request.
- **Safari and Firefox.** The page audit runs in Chromium only.
- **What happens after several steps in a real browser.** The audit opens each page and what it holds, but it does not work through a task. The other browser checks do, and CI does not run them because they take too long.
- **Speed.** Nothing here measures it. `PERF.md` does.
- **Real outside services.** Google, Coolify, Docker and mail are stand-ins that answer the way we believe the real ones do.
- **The production image.** One bug needs it built. `score` leaves that check out, and `recorded` runs it.
