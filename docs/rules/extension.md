# Browser extension

## Builds

- A Firefox build writes every match pattern and host permission without a port, each once, because Firefox ignores a pattern whose host has one, so the page bridge and the Pick script also run on an origin with a port such as `http://localhost:3001` or `http://[::1]:3001`. Chrome keeps the port. The background finds an open MFC tab by its host alone and keeps only a tab on the MFC origin, so Firefox reuses it too.
- Every extension script turns off zod's eval probe inside the wrapper WXT writes, before zod loads, so the extension CSP reports no eval and an injected collector still answers with its own value.
- A release has a content script on `https://myakiba.app/*` and `https://www.myakiba.app/*`, because the site answers at both, and its background trusts pages of exactly those two origins. `webOriginsOf` in `packages/env/src/extension.ts` is the one list. Any other build trusts only its own `WXT_WEB_ORIGIN`.
- A new site in the manifest costs every user a step: Chrome turns the extension off until they accept it, and Firefox leaves the site out until they allow it. `apps/extension/STORE.md` has the clicks.
- In a release Firefox, checked against the SHA-512 digests pinned in `apps/extension/e2e/firefox.ts`, the myakiba page finds the extension, a Pick reaches the page and is forgotten once saved, and an Item Refresh carries its picture, in the open MFC tab when there is one.
- A change to the extension's permissions, hosts or content-script matches needs a person's review.

Enforced by: `apps/extension/lib/firefox-build.test.ts`, `apps/extension/lib/built-scripts.test.ts`, `apps/extension/lib/mfc-tab.test.ts`, `apps/extension/lib/release-profile.test.ts`, `apps/extension/lib/manifest-policy.test.ts`, `apps/extension/e2e/firefox-bridge.e2e.test.ts`, which installs the build in a release Firefox over WebDriver BiDi, and `apps/extension/e2e/www.e2e.test.ts`, which runs Chrome and that Firefox at both addresses. CI runs neither browser check. The review is judgment.

## Picks

- The extension deletes a pick only when the Add page reports it saved or discarded, the user unpicks it, its private window closes, it is 14 days old, or its stored page fails its schema, which nothing can read. An index that fails its schema is rebuilt from the stored pages.
- The Add page reports a pick saved only after the server saved its Item, and discarded only when the user discards it, so a pick whose save failed stays in the extension.
- Each browsing context sees only its own picks, a private window's picks stay in session storage, and only the top frame of an MFC Item page may pick or unpick that page's Item.
- With several Add tabs open, a pick belongs to the tab that took it, on any of its pages, until that tab saves or discards it, the extension drops it, or the tab closes, so no other tab uploads it, and no tab uploads a pick any tab saved or discarded, even after that tab closed. Tabs of one address share this through Web Locks and `localStorage`, which the other address cannot see.
- Between the two addresses the background decides: a take leaves out each pick that an open tab of the other address has taken. A take holds every pick it hands over for its address, even when that tab uploads nothing, as when it was hidden meanwhile, until the tab leaves or the background idles. The background keeps this in memory, so once the browser stops it, the other address may take the pick.
- The background refuses a discard of a pick that the other address holds by then, and the page drops the row and says where the pick may be. It always accepts a report of a saved pick.
- A pick that a closed tab saved but did not report is uploaded again by the other address, which refreshes the same Item.
- When another account signs in, a pick not uploaded yet stays in the extension for that account's Add page, a pick the server saved is still reported saved, and neither shows on the new account's page.

Enforced by: `apps/extension/lib/picks.test.ts`, `apps/extension/lib/pick-host.test.ts`, `apps/extension/lib/port-host.test.ts`, `apps/web/src/data/picks.test.ts`, `apps/web/src/data/resources/add.test.tsx` and `apps/extension/e2e/www.e2e.test.ts`.
