# Lighthouse Performance log

Goal: a median Performance score of 100 on mobile and desktop, with nothing visible changed.

## Baseline, commit 0fbc67fab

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

## Design check

22 screenshots of the public pages, in both themes at 390 and 1440 px, were taken before the first change and compared
after each one. They fix the clock and ask for reduced motion, so the demos and the shelf stand still. They leave out
the frame of the sign-in check on `/login` and `/signup`. The entrance animation is compared frame by frame instead.
The screenshots are not in the repo, because they match only on the Mac that took them.

## What applies from the docs

- Chrome leaves an element with an opacity of 0 out of LCP: <https://web.dev/articles/lcp#what-elements-are-considered>.
- The app is built with Vite 8 and React 19, and `apps/web/scripts/prerender.ts` writes the homepage's HTML. Vite has no option for the
  order in which that page asks for its files, so the order is set in `apps/web/scripts/prerender/scripts.ts`.

## Log

Mobile medians. Each comparison alternated its builds, and each run waited for an idle CPU.

| Change                                                  | Before        | After                            | Verdict              |
| ------------------------------------------------------- | ------------- | -------------------------------- | -------------------- |
| Start the hero's entrance at an opacity of 0.01         | 89, LCP 3705  | 98, LCP 2404 (3 runs)            | kept                 |
| Ask for code two frames after the pictures load         | 98            | 98 [97-100], LCP 2402 (5 runs)   | replaced by the next |
| Ask for code two frames after the browser's first paint | 98, LCP 2402  | 100 [100-100], LCP 1352 (5 runs) | kept                 |
| Ask for the shelf's picture from the head               | 100, LCP 1352 | 100, LCP 1351 (5 runs)           | reverted, no gain    |
| Send the changelog's cover as WebP, 533 KB to 73 KB     | 88, LCP 3701  | 96, LCP 2578 (3 runs)            | kept                 |

Without the opacity change the final build scores 90 [89-90], so the homepage needs both.

## Summary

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

## Open blockers

`/login`, `/signup` and `/privacy` score 98 on mobile, and `/changelog` 95. They paint only after about 450 KB of
code, styles and fonts, near 1.9 s. Prerendering them as the homepage is would fix that, and is a decision for the
owner. Fewer font bytes would help a little.
