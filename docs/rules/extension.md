# Browser extension

## Builds

- A Firefox build writes every match pattern and host permission without a port, each once, because Firefox ignores a pattern whose host has one, so the page bridge and the Pick script also run on an origin with a port such as `http://localhost:3001` or `http://[::1]:3001`. Chrome keeps the port. The background finds an open MFC tab by its host alone and keeps only a tab on the MFC origin, so Firefox reuses it too.
- Every extension script turns off zod's eval probe inside the wrapper WXT writes, before zod loads, so the extension CSP reports no eval and an injected collector still answers with its own value.
- In a release Firefox, checked against the SHA-512 digests pinned in `apps/extension/e2e/firefox.ts`, the myakiba page finds the extension, a Pick reaches the page and is forgotten once saved, and an Item Refresh carries its picture, in the open MFC tab when there is one.
- A change to the extension's permissions, hosts or content-script matches needs a person's review.

Enforced by: `apps/extension/lib/firefox-build.test.ts`, `apps/extension/lib/built-scripts.test.ts`, `apps/extension/lib/mfc-tab.test.ts`, and `apps/extension/e2e/firefox-bridge.e2e.test.ts`, which installs the build in a release Firefox over WebDriver BiDi and which CI does not run. The review is judgment.

## Picks

- The extension deletes a pick only when the Add page reports it saved or discarded, the user unpicks it, its private window closes, it is 14 days old, or its stored page fails its schema, which nothing can read. An index that fails its schema is rebuilt from the stored pages.
- The Add page reports a pick saved only after the server saved its Item, and discarded only when the user discards it, so a pick whose save failed stays in the extension.
- Each browsing context sees only its own picks, a private window's picks stay in session storage, and only the top frame of an MFC Item page may pick or unpick that page's Item.
- With several Add tabs open, a pick belongs to the tab that took it, on any of its pages, until that tab saves or discards it, the extension drops it, its account signs out or changes, or the tab closes, so no other tab uploads it, and no tab uploads a pick any tab saved or discarded, even after that tab closed.
- Picks belong to the browser, not to an account, so a sign-out or an account change deletes none. The Add page then starts with no rows and takes again every pick not yet saved. An upload already sent keeps its pick until the server answers, and the pick is reported saved if the server saved it, but its Item joins no draft.

Enforced by: `apps/extension/lib/picks.test.ts`, `apps/extension/lib/pick-host.test.ts`, `apps/extension/lib/port-host.test.ts`, `apps/web/src/data/picks.test.ts` and `apps/web/src/data/resources/add.test.tsx`.
