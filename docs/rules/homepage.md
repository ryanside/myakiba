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
- The small fonts hold the letters in `apps/web/src/prerender/letters.txt`: when the build names a missing one, add it there and run `apps/web/scripts/cut-fonts.py`. See [Fonts](#fonts).
- Where the homepage shows something else per browser or width before React runs, the first view's styles in `apps/web/scripts/prerender/styles.ts` must show the same, so nothing moves when React takes over.
- Run `apps/web/scripts/shelf-pictures.ts` again when the shelf's items change, and copy the new heights into `heading-item.tsx`.
- Run `bun run small-items` in `apps/web` again when a photo in `apps/web/public/` changes.

Enforced by: `apps/server/src/html-headers.test.ts` for which page gets the file, `apps/web/scripts/used-css.test.ts` for the styles it keeps, `apps/web/src/lib/app-styles.test.ts` for the wait, and the build for the markup's letters. That the first view matches the page, and the letters that only code or the 3D shelf writes, are judgment.

## Fonts

- `apps/web/scripts/cut-fonts.py` cuts Allo, Orbitron, and Inter's Greek letters and four of its marks down to what the site shows, and writes `apps/web/src/fonts/` and the fonts in `apps/web/src/prerender/`. Never edit those by hand. The build does not run it: run it yourself and commit what it writes. Its first lines name the Python packages it needs.
- Run it again after a change to `letters.txt`, and after you change the script for one of these: a new version of a font, a text weight outside 400 to 600, an OpenType feature other than `tabular-nums`, or a letter that most pages show and `allo-core.woff2` lacks. The 3D shelf also needs a run for a letter on its canvas that `letters.txt` lacks, since the build sees only the markup.
- Every page but the homepage preloads the two core files. The homepage carries the letters of its first paint inside its HTML. A browser fetches `allo-extended.woff2` for a symbol, such as `₩` or `™`, or an accented letter the core lacks, such as `Ł` (the core has `À` to `ÿ` and the long vowels of Japanese names, such as `ō`), `allo-rest.woff2` for Cyrillic, Vietnamese and rare letters, `inter-greek.woff2` for Greek, which Allo lacks, as in `Ω` or `α`, and `inter-marks.woff2` for the greeting's `˂˃˵˶`.
- The extended file holds the core's letters too, and the rest file holds both, because no browser spaces two letters from different files by their pair. Once a page has fetched one, `keepWordsWhole` in `apps/web/src/lib/load-font.ts` sets all of the text in it, so keep `"Allo Whole"` before `"Allo"` in every font stack.
- All faces of a family declare the same `font-weight`, or the browser never uses the odd one.
- The script keeps some data that looks unused: Safari picks no optical size without `STAT`, and macOS smooths letters otherwise without the glyph names and the font's box. It fails if a cut font lost them or draws a letter elsewhere than its source.

Enforced by: `apps/web/src/fonts/fonts.test.ts` for the weights and features that the styles ask for, `apps/web/e2e/web-fonts.e2e.test.ts` for which file a text fetches and for its spacing, and the script for the files. When to run it for a font's new version or a canvas letter is judgment.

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
