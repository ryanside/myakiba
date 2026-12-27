# Public pages

A visitor reads what myakiba does on the homepage, what changed in the changelog, and how data is used in the privacy policy, all without an account.

## Sub-features

- `homepage` shows the product, its demos and the links to sign in and sign up.
- `changelog` lists the entries and opens one.
- `privacy` shows the privacy policy.

## How to get to it (user POV)

- `<url>/`, `<url>/changelog` and `<url>/privacy`.
- The homepage's footer links `Changelog` and `Privacy`. The app's sidebar links `Changelog` too.

## Driving it with preview tools

Preconditions:

- A run is up. Use an `incognito` profile tab for a signed-out visitor.

- **Homepage.** `preview_navigate` to `<url>/`. The title is `myakiba - Collection Manager for Japanese Collectables` and the first heading is `A modern collection manager.`. The page links `/login` as `Sign in` and `/signup` as `Get started`. Its extension link opens the build guide, because a run's address never offers the stores' extension.
- **Changelog.** `preview_navigate` to `<url>/changelog`. The title is `Changelog - myakiba`. Click `main a[href^='/changelog/'] >> nth=0`. The entry opens at `/changelog/<slug>`, and the page title is `<entry title> - myakiba`.
- **Privacy.** `preview_navigate` to `<url>/privacy`. The title is `Privacy policy - myakiba`.

## Gotchas

- The demos show made-up Items and Orders, not the run's data.
- The homepage's header has a `Changelog` link that a 1280 px window hides at the top of the page, so click the footer's.
- `link[rel=canonical]` names `https://myakiba.app` on every address, a run's too.
