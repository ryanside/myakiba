# Web app

## Route loaders

- A web page that reads user data starts its first reads from its route `loader`: return `preloadPage(cause, () => [preload(queryClient, read, input)])` from `apps/web/src/data/client.ts`.
- A hover waits for those reads, and a click during that wait waits with it. A navigation without a hover starts them without waiting, and a navigation within the page leaves them to the page.
- Build each read's input with one function that the loader and the screen both call, so they share its key, and give a preloaded read a `staleTime` so the screen does not fetch it again.
- Sidebar warm-up loads route code only, never data.

Enforced by: `apps/web/src/components/sidebar/app-sidebar-preload.test.tsx` covers warm-up and Collection. Other pages' loaders are judgment.

## Number links

- A number or badge links to another page only when that page shows the same number.
- The Dashboard's cards open Collection, Orders or Expenses, and its Monthly tab's Total Items has no link, because no page lists Order Items of every status. Undated Spend opens Orders and Collection with their `undated` filter, one link for each part. An Item Entry badge on an Item page links only when an Owned Collection Item has that Item Entry.
- A link whose filter or count changes changes on both ends.

Enforced by: `apps/server/src/routers/number-links.test.ts` compares both ends through their routes, and `apps/web/src/components/number-links.test.tsx` checks where each link goes. A new link is judgment.

## Kept place

- A page that calls `useKeptView` and shows its list through `useWindowRows` or `useMasonryTiles` comes back from a reload, and from Back when its answers are gone, with the same row or masonry tile at the top of the window, or as near as the list allows.
- The list puts the window at its place before it measures a row, and holds that row there while rows load, through `useListPlace` and `useSavedPlace` in `apps/web/src/hooks/scroll-place.ts`. A masonry gallery then places its tiles outward from the one that was first in the first column. A wheel turn, touch, press or key ends that, so the collector keeps their own place and the page stays still.
- Until it is at its place the list shows no rows: render `spaceAfter`, or a gallery's `height`, as its height, start no row read, and pass `isLaidOut` false while its layout is unknown.
- `useListPlace` turns the browser's scroll anchoring off for the page while it is mounted.
- An open `ActionBar` at the bottom adds room below the page for its own height, however many lines it wraps to, so the last row or tile scrolls above it. The room goes only once it is out of sight, so neither opening nor closing the bar moves the page.
- Give a page neither a scroll restore nor bottom padding for the bar of its own.
- A new bulk action in that bar shows its cap and is disabled above it.
- The browser check runs with `bun run e2e` in `apps/web` and needs Playwright's Chromium, Firefox and WebKit.

Enforced by: `apps/web/src/hooks/use-window-rows.test.tsx`, `apps/web/src/components/masonry-place.test.tsx`, `apps/web/src/components/ui/action-bar.test.tsx`, and `apps/web/e2e/ordered-list.e2e.test.ts`, which neither `bun run test` nor CI runs.

## Release dates

- Every web screen shows an Item Release date, an Order Release Date, and a Realized Expense Date that falls back to one through `formatReleaseDate` in `apps/web/src/lib/date-display.ts` whenever the value carries a precision, never a date formatter of its own.
- Every field that edits an Order Release Date is a `PopoverReleaseDateCell`, so a month whose day nobody knows can be picked everywhere.
- A date known to its month reads "Jun 2026" and one known to its year reads "2026", whatever the date format setting; only a date known to its day shows a day.
- In the Calendar and the Dashboard's release calendar, a release known only to its month or year never sits on a day: it comes after its month's day groups, under "Sometime in February" or "Sometime in 2027" (a year-only release starts January 1, so it ends January), no day of the month calendar marks it, and a day filter never matches it. `releaseGroupCaption` and `releaseCalendarOrder` in `apps/web/src/lib/date-display.ts` decide both for the two pages.

Enforced by: `apps/web/src/lib/date-display.test.ts`, and `apps/web/src/components/calendar/calendar-days.test.tsx` for the Calendar and `apps/web/src/components/dashboard/release-calendar.test.tsx` for the Dashboard. A new reader that formats a release date itself is judgment.

## Add surfaces

The Add page builds its surfaces from the shared components. A non-test file in `apps/web/src/components/add/` or `apps/web/src/components/fill/` writes or creates no raw `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>` or `<td>`, imports no `ui/card`, and uses none of `bg-card`, `bg-popover`, `ring-foreground`, `rounded-xl`, `rounded-2xl`, `rounded-3xl`, `rounded-[…]`, `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-2xl`, any `backdrop-blur` or `bg-background/`.

Change the shared component instead, or add one to `apps/web/src/components/ui/`.

Enforced by: `scripts/add-surfaces.test.ts`, which proves Add uses the shared parts. Its pixels are judgment.

## Destination sentence

The Add page's destination sentence stays on one line inside its row at every width, with any destination, count and List title: each width shows the words and controls that fit it, nothing overlaps, the commit's name is its whole label, and the Lists popup stays with its one trigger across a resize.

The check runs with `bun run e2e` in `apps/web` and needs a Playwright Chromium.

Enforced by: `apps/web/e2e/add-sentence.e2e.test.ts`, which neither `bun run test` nor CI runs.

## Opening view

- With no saved view, Orders and Collection open on cards in a window narrower than 768 px and on the compact table in a wider one. A saved view wins at any width, and opening a page saves nothing.
- The view holds until the page opens again, so turning a phone never swaps it under an open edit.
- Settings shows the view each page would open in at the window's width. Pages read it through `useViewPreference` and Settings through `useNextView`, both in `apps/web/src/lib/layout-preferences.ts`.

Enforced by: `apps/web/src/components/opening-view.test.tsx`.

## Masonry

- A masonry gallery has the same gap between every two tiles of a column, and only the end of the list is uneven. Each next tile goes under the shortest column, tiles mount one by one near the window, and a tile on screen keeps its column while the page scrolls.
- Back finds every tile at the same pixel, and Tab goes through the tiles in the list's order.
- `Masonry` in `apps/web/src/lib/masonry.ts` decides each tile's place, outward from the window, because a tile's height is known only once it is on the page.
- The browser check runs with `bun run e2e` in `apps/web` and needs Playwright's Chromium, Firefox and WebKit.

Enforced by: `apps/web/src/lib/masonry.test.ts`, and `apps/web/e2e/ordered-list.e2e.test.ts`, which neither `bun run test` nor CI runs.

## Icons

- The icons are Lunicons, solid by default. The Lunicons CLI copies each one into `apps/web/src/components/icons/` as a component that draws in the text color, so color it with a text class. A solid icon is all fill and an outline icon is all stroke, so never set `fill` or `stroke` on one. An on and an off state differ by color, as the stars do.
- Take the outline when the fill covers what the drawing is meant to show: the glass of a lens, the iris of an eye, the panes of a window, or an arrow crossing a frame. An icon next to one of these in the same toolbar follows it, as Filter follows Search.
- Take every chevron and direction arrow, and every other icon that `apps/web/src/lib/icons.ts` names, from that file by its meaning. Add a new meaning there.
- Import every other icon from its own file, such as `@/components/icons/package-icon`. Never import from an index of the folder: it pulls every icon into the homepage's chunk.
- To add an icon, run `bunx lunicons-cli@0.1.0 add <name>` in `apps/web`. It takes the solid style from `apps/web/lunicons.json`. Add `--style outline` for an outline. Most icons need the owner's key in `LUNICONS_KEY`. Then delete the `index.ts` it writes, rename the new file to kebab case, as in `package-icon.tsx`, because the lint rejects the CLI's `PackageIcon.tsx`, and run `bunx oxfmt` on it.
- Add only icons the app uses, and never edit their paths. The root `NOTICE` covers the folder, as the Lunicons license asks, so keep every Lunicons icon in it. The one copy outside it is the loading sign in `apps/web/index.html`, which shows before any script loads and matches `loader-3-icon.tsx`, so change the two together.

Enforced by: `apps/web/src/lib/icons.test.ts` checks the imports, and `bun run knip` fails on an icon nothing uses. An on and an off state that look the same are judgment, except the Wishlist button's in `apps/web/src/components/wishlist/wishlist-toggle-button.test.tsx`.

## Lazy pictures

The Calendar's cards and year covers and the Dashboard board's cards pass `loading="lazy"` to `ImageThumbnail`, because those pages put every row and card on the page at once, on screen or not.

A caller that mounts only what is near the window, such as the Orders and Collection tables and Cmd+K, leaves it out: it would load the same pictures, each asked for a frame later.

Enforced by: `apps/web/src/components/calendar/calendar-days.test.tsx` and `apps/web/src/components/dashboard/order-kanban-cut.test.tsx`. A new page that puts every row on the page is judgment.

## Fill menu

- When the Fill menu opens down or up in a 1280 by 800 window with a Shop or Tags suggestion list open, clicking the Fill button fills and clicking a Shop suggestion picks it. When the menu opens down in a 900 by 560 window with Shop suggestions open, clicking its trigger closes the menu and clicking the Fill button fills.
- A long tag wraps inside its own chip.
- The check runs with `bun run e2e` in `apps/web` and needs a Playwright Chromium.

Enforced by: `apps/web/e2e/fill-menu.e2e.test.ts`, which neither `bun run test` nor CI runs.

## Layout shift

- Nothing moves unless the collector moves it. Loading a page, switching a tab and pressing a quick filter leave the rest of the page in place.
- A skeleton is as tall as what replaces it, wraps where it wraps and keeps the lines around it, such as a footer or a row of page buttons.
- When nobody knows how long loading content is, such as the devices in Settings or the releases of an Item, show nothing under it until it loads. A title or a line that can wrap counts too. Hide what is under it with `invisible`, which keeps its room.
- Tabs that show the same kinds of parts lay them out with the same component, as the Dashboard's tabs do with `apps/web/src/components/dashboard/tab-layout.tsx`. `TabsContent` hides the closing panel at once, because Base UI keeps it on the page for a frame or more and the new panel would open under it.
- A tab, filter or sort that changes the URL navigates with `resetScroll: false`, as `useFilters` does, or the page jumps to the top. A new page of rows starts at the top.
- A page that gets shorter than the window while it loads loses its scroll place, so a loading Dashboard board is as tall as the window. A month or a filter with too little to fill the window still moves up, because nothing is left to scroll.
- A control that is only sometimes useful is disabled rather than absent, unless nothing moves when it comes and goes, as with the × in a search box and Clear all at the end of the chip row.
- Opening a row, sorting and adding a filter from the Filters menu move what they change. So does a quick filter that replaces a filter with a chip of its own, because that chip goes. The Filters menu and a chip's editor stay where they opened while the chips and rows under them change.

Enforced by: `apps/web/e2e/layout-shift.e2e.test.ts` follows the Dashboard's tabs in every frame at seven widths, and `apps/web/e2e/small-screens.e2e.test.ts` the Filters menu and the Calendar's months. Other pages are judgment.
