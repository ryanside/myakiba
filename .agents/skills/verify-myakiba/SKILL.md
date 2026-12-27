---
name: verify-myakiba
description: Launch an isolated production build of myakiba (the Elysia server plus its bundled React web app, against throwaway Postgres, Redis and S3 in Docker) and drive the web UI in T3's preview browser to prove a change works. Use when asked to verify, demo, screenshot or reproduce a myakiba behavior in the real app rather than in unit tests, or when a poteto-mode playbook needs runtime evidence for a myakiba change.
---

# Verify myakiba

Run every command from the root of the myakiba checkout you are verifying. `H=.agents/skills/verify-myakiba/scripts/verify.sh`, relative to that root, so each checkout runs its own copy. `up` builds whichever checkout it runs in, including a worktree.

The helper builds this checkout's `packages/db/Dockerfile` and `apps/server/Dockerfile` images, the same ones CI smokes and production runs. It serves the API and the web app from one origin, `http://v<port>.localhost:<port>`, on a free port of 127.0.0.1. It never touches the operator's `bun dev` stack on ports 3000, 3001, 5432 and 6379, or Compose's `myakiba-*` containers. Each run is labeled `verify-myakiba.run=<run>`, so runs can sit side by side. Each run also has its own host, so the shared preview browser keeps its cookies apart from the others': several runs can be signed in at once in one profile. Never wait for another run to finish with the browser. Open your own tab and drive it.

Picks, Item Refresh and item pictures need the myakiba browser extension and a MyFigureCollection sign-in. The preview browser has no extension, so do not verify them here. `features/README.md` lists every surface this harness cannot reach.

## Launch

```bash
$H up
```

It prints `ready: run=<run> url=<url> build=<build> evidence=<dir>` once `/health` and `/api/auth/ok` answer 200 and `/login` serves the web bundle. Allow about 30 s with a warm Docker cache and several minutes cold. `db-push` creates the schema on an empty database before the server starts. `up` also starts a MinIO S3 store for item pictures on a second free port. Nothing reachable here stores a picture, and `doctor` does not check that container.

The web bundle has `VITE_SERVER_URL=<url>` baked in at build time. Rebuild after every source change with a new `$H up`. A running instance does not hot-reload.

Seed a signed-up, email-verified user. Defaults are `verify@example.com` and `verify-password-1`.

```bash
$H seed-user <run> [email] [password] [--generated-username]
```

Seeding signs up through the real `/api/auth/sign-up/email` route with Cloudflare's always-pass Turnstile test keys. Like the sign-up form, it sends a username, the email's part before `@`. With `--generated-username` it sends none, so the server names the account `user<id>` as it does a Google sign-up. It then sets `email_verified` in Postgres, because Resend runs with a fake key and no mail arrives. Seeding is setup. The sign-in itself is driven through the UI (see `features/sign-in.md`). Turnstile needs internet access to `challenges.cloudflare.com`.

Seed three Items into that user's Item Database. `features/README.md` lists them.

```bash
$H seed-items <run>
```

Print the password-reset link that the email would hold, after the `Forgot password?` form was sent for that user. `features/sign-in.md` drives it.

```bash
$H reset-link <run> [email]
```

## Doctor

```bash
$H doctor <run>
```

Read-only. It checks that the run's Postgres, Redis and server containers run, that the server owns `127.0.0.1:<port>`, that `/health` is `{"status":"ok"}`, and that `/api/version` reports the build the run was started from. It warns when the checkout changed since the build. Run it first, and again whenever anything looks off. `$H list` shows every run that still has state. A run whose containers were removed without `down` stays listed until `$H down <run>`.

## Drive

Use T3's `preview_*` tools on the run's URL. Open your own tab with `preview_open` and `reuseExistingTab: false`, and pass its `tabId` on every call.

- Act with `preview_act`. Its `action` is `"click"`, `"type"` with `text`, `"hover"`, or `"press"` with `key`. Add `clear: true` to replace a field's value. Give a CSS target as `selector`, not `locator`.
- Target elements by ARIA role and accessible name: `locator: "role=button[name='Sign in']"`. Scope inside a dialog by its title with `role=dialog[name='Add to List'] >> role=button[name='Save']`.
- Wait on outcomes with `preview_wait_for` (`urlIncludes`, `text`, `locator`), never fixed sleeps.
- Read state with `preview_evaluate`, for example `fetch('/api/auth/get-session').then(r => r.json())` for the signed-in user, or `document.querySelector('main').innerText` for visible text. `preview_snapshot` with `save: true` returns only the URL and a `screenshotPath`.
- Check side effects outside the browser. `$H psql <run> "<sql>"` reads Postgres. `$H logs <run>` shows the server's request log, one JSON line per request with method, path and status.

`features/README.md` indexes the user-facing features and holds the driving conventions the recipes share. Each feature file is the recipe for that feature. A proof covers every entry point the feature file lists, not just the most convenient one.

## Evidence

Save everything under `~/.cache/verify-myakiba/<run>/evidence/<feature>/`. `$H down` keeps this directory.

- Capture the action and the resulting state. Save a `preview_snapshot` with `save: true`, then copy the returned `screenshotPath` into the evidence directory. Save the `preview_evaluate` result that shows the state as JSON next to it.
- Prove side effects with a second view: the Postgres row after a write, the request line in `$H logs`, the session in `/api/auth/get-session`.
- Drive the real user path. Do not call API routes in place of clicking the UI, except for `seed-user` setup.
- Record the run, build and URL in each evidence file. `$H doctor` prints all three.

## Cleanup

```bash
$H down <run>
```

It removes only the run's labeled containers and network, its two images, and its state and logs. It prints the evidence path it kept. Close your preview tabs with `t3_preview_close`. Run `down` after every failed attempt too. Never `docker rm` by name pattern or kill processes by name.

## Gotchas

- A second boot of the same build usually gets the same URL, so the browser still has the `localStorage` of the earlier run, such as a saved table view. A reused tab keeps its `sessionStorage` too. Clear both with `preview_evaluate` and `localStorage.clear(); sessionStorage.clear()`, then reload, before you check a default.
- `preview_snapshot` can time out on every page, even `https://example.com`, while click, type, wait and evaluate still work. The T3 preview host is wedged, not the app. Ask the operator to show the browser pane, then retry. Until then, read state with `preview_evaluate` and say in the report that no screenshot was captured.
- A new user sees a `Welcome to myakiba.` onboarding dialog over the dashboard on first sign-in. Its first step starts currency and date format from the browser's locale, and asks for a username only when the account holds a generated name. The account stores whether it was seen in `user.has_seen_onboarding`: sign-up writes `false`, and that step's `Continue`, closing or finishing the dialog writes `true`. A freshly seeded user therefore sees it once per run. Skip it with `$H psql <run> "update \"user\" set has_seen_onboarding = true"` before sign-in, or walk it per `features/sign-in.md`.
- `seed-user` is safe to repeat. On success it prints the account's current username, and for an email that already exists it exits 0 as well. An existing account keeps its original password, so sign in with that one. Without `--generated-username`, the username is the email's part before `@`, keeping letters, digits, `.` and `_`; it must have at least 3 characters and not belong to another account, or the seed fails. With `--generated-username` no username is sent and the server picks one, so that rule does not apply.
- `CORS_ORIGIN`, `BETTER_AUTH_URL` and the baked `VITE_SERVER_URL` all use the `url` that `up` printed. Open exactly that, not `localhost:<port>` or `127.0.0.1:<port>`. Browsers resolve every `*.localhost` name to this machine. If your own `curl` cannot, add `--resolve v<port>.localhost:<port>:127.0.0.1`.
- Visiting `/login` while signed in redirects to `/dashboard`. Sign out first, or open an `incognito` profile tab, to drive sign-in again.
