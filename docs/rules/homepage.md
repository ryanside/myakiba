# Homepage and public files

## Assets

- Browsers keep a file under `/assets/` for a year and never ask for it again, so every file there has a hash of its contents in its name, and nothing changes one after it is named.
- A file under `/assets/` that does not exist answers 404 with `no-store`, since Cloudflare tells browsers to keep a 404 without a Cache-Control for hours. Files with fixed names keep one day, and HTML names no caching.
- The build id stands in a `<meta>` in `index.html` and `home.html`, and `apps/web/src/lib/build-id.ts` reads it. Never put the id, or another value that changes with each build, in a script or stylesheet, and never read `import.meta.env` whole: that file and every file that imports it would get a new name in each deploy, and every returning user would download them again.

Enforced by: `apps/server/src/html-headers.test.ts` for the headers, `apps/web/src/components/new-version.test.tsx` for the notice that a new version is out, and `scripts/image-smoke.sh` run by `.github/workflows/ci.yml` for the headers and the build id in the production image's bundle. A hash in every name, and another value that changes with each build, are judgment.

## Prerender

- The server sends `home.html` for `/` alone, and `index.html` when the build has none. `apps/web/scripts/prerender.ts` writes it after `vite build`: the homepage's markup, the styles and letters of its first paint, and its files in the order a reader misses them, pictures, then code, then the 3D shelf.
- The code is requested only after the browser's first paint, or after two seconds without one, and the hero's entrance starts at an opacity of 0.01, not 0, or Chrome counts the page's largest paint about a second late.
- The app's whole stylesheet and the full fonts wait until a reader heads for another page. Until then the page has a stylesheet cut from the app's by the class names in its code, so spell a class out whole; `apps/web/src/lib/app-styles.ts` adds the whole one.
- The small fonts hold the letters in `apps/web/src/prerender/letters.txt`: when the build names a missing one, add it there and run `apps/web/scripts/first-letters.sh`.
- Where the homepage shows something else per browser or width before React runs, the first view's styles in `apps/web/scripts/prerender/styles.ts` must show the same, so nothing moves when React takes over.
- Run `apps/web/scripts/shelf-pictures.ts` again when the shelf's items change, and copy the new heights into `heading-item.tsx`.
- Run `bun run small-items` in `apps/web` again when a photo in `apps/web/public/` changes.

Enforced by: `apps/server/src/html-headers.test.ts` for which page gets the file, `apps/web/scripts/used-css.test.ts` for the styles it keeps, `apps/web/src/lib/app-styles.test.ts` for the wait, and the build for the markup's letters. That the first view matches the page, and the letters that only code or the 3D shelf writes, are judgment.

## Loading sign

- `apps/web/index.html` serves every page but the homepage and shows a spinner of its own until React fills `#app`. It has the look and the place of `defaultPendingComponent` in `apps/web/src/router-options.tsx`, which follows it, so change both together.
- A stylesheet in the HTML would hold back the first paint. The build marks each one `disabled` and preloads it, and `appStyles` turns them on before `apps/web/src/main.tsx` renders. Render nothing before that, or a page shows unstyled. A stylesheet that fails does not hold the page: it opens without that one, as it would with a plain link.
- The homepage has a first view of its own, so `apps/web/scripts/prerender.ts` leaves the sign out of `home.html`.

Enforced by: `apps/web/e2e/loading-sign.e2e.test.ts` for the first paint, the place and the wait for the styles. The spinner's look is judgment.

## App fonts

- `apps/web/scripts/fonts.py` cuts Inter and Orbitron from the `@fontsource-variable` packages into `apps/web/src/fonts/`, and its output is committed. The build does not cut fonts. In `apps/web`, run `pip install "fonttools[woff]==4.62.1"` and `python3 scripts/fonts.py`, and commit what changes.
- Run it again after an update of a font package, for a weight under 400, a font axis or an OpenType feature that the script leaves out, such as `slashed-zero`, or to move a character between files. New text needs no run: every character the packages have is in one of the files.
- Each font has a core file, which `index.html` preloads, and files that a browser fetches only for a character in their `unicode-range`. Letters that kern with each other stay in one file, or the space between them changes.
- After a run, compare screenshots with the old fonts on macOS in Chrome, Firefox and Safari. macOS fits letters to whole pixels by glyph names, the letters X and o, and the font's bounds, which font tools drop, so text can turn softer with the same outlines.
- Both fonts allow cut copies under the SIL Open Font License, which reserves the name Orbitron, so the script renames that font inside its files. The name in CSS stays.

Enforced by: `apps/web/src/fonts/fonts.test.ts` for the package versions and the light weights. The rest is judgment.

## Page tags

- A public page takes its tags for search engines and link previews from `pageTags` in `apps/web/src/lib/page-tags.ts`, with its own address. A tag marked `data-site` in the HTML describes the whole site and goes once a page with an address of its own shows, so every public page, the homepage too, sets all of its tags.
- `index.html` serves every page but the homepage, so it holds no address, and `apps/web/scripts/prerender.ts` writes the homepage's into `home.html`.
- A crawler that runs no script reads the HTML's tags alone.

Enforced by: `apps/web/src/lib/page-tags.test.tsx`. A new public page, and the homepage's address in its HTML, are judgment.

## Homepage code

- The homepage loads only the code it uses before it answers the reader. `apps/web/src/main.tsx` starts with a router that knows the homepage alone, and `apps/web/src/pages.tsx` holds every other page with the session, the data and the toasts. That file loads only at a hover, a touch or a click that needs it, and the click waits on the homepage for it and for the app's whole stylesheet. If it fails to load, the browser opens the page itself.
- A demo below the first view loads when the reader comes near it. A 3D canvas opens then too, and once it is far away it gives its graphics memory back until the reader returns, so its stage must draw the same after `wake` as before `sleep`.
- So import nothing into `main.tsx`, `routes/__root.tsx`, `router-options.tsx` or the homepage that brings Zod, react-query, Base UI popups, Better Auth or `apps/web/src/data/`, and render what the app's pages all need in `pages.tsx` or `routes/(app)/route.tsx`.

Enforced by: `apps/web/src/lib/late-pages.test.tsx` for the hover, the click and the failed load, and `apps/web/src/components/homepage/later.test.tsx` for the demos, and `apps/web/src/components/homepage/showcase/use-stage.test.tsx` for when a canvas sleeps and wakes. What the homepage imports is judgment.

## Demos

- A homepage demo costs the frame only what the reader can see. Its fake cursor hit-tests the stage only on or beside a `data-cursor` element or something inside one, since the test restyles part of the stage twice. A `data-cursor` box holds everything that should change the cursor: text or a pseudo-element that sticks out of it does not count.
- A demo more than half a window off screen gives up its layers, and the scroll event that nears it gives them back before that frame paints.
- Do not skip its painting with `content-visibility`, which shows a blank demo after a jump.

Enforced by: `apps/web/src/components/stageshow/kit/stage-cost.test.tsx`. The blank demo and a layer in a demo's own CSS are judgment.
