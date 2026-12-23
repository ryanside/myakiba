import { useElementScrollRestoration, useRouter } from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";

/** The most history entries whose view is kept. The oldest goes first. */
const MAX_KEPT_VIEWS = 20;

const keptViews = new Map<string, unknown>();

const entryKeyOf = (location: AnyRouter["latestLocation"]): string =>
  location.state.__TSR_key ?? location.href;

/**
 * After a reload the router restores the scroll once, while the list still loads and the page is
 * too short for it. This asks again as the page grows, until the place fits or the collector acts.
 */
function restoreScrollAsPageGrows(place: Pick<Window, "scrollX" | "scrollY">): () => void {
  const waiting = new AbortController();
  const stop = () => waiting.abort();
  const observer = new ResizeObserver(() => {
    window.scrollTo({ left: place.scrollX, top: place.scrollY });
    if (window.scrollY >= place.scrollY - 1) stop();
  });
  waiting.signal.addEventListener("abort", () => observer.disconnect());
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(type, stop, { capture: true, passive: true, signal: waiting.signal });
  }
  observer.observe(document.body);
  return stop;
}

/**
 * What a page keeps about its view outside React state, such as which rows are expanded. Back and
 * Forward to the same history entry find the same object again, by the key the router restores
 * scroll with. A new visit starts from `create`. A reload comes back to the scroll place it had.
 */
export function useKeptView<View extends object>(create: () => View): View {
  const router = useRouter();
  const view = useMemo(
    () => (keptViews.get(entryKeyOf(router.latestLocation)) as View | undefined) ?? create(),
    [router, create],
  );
  const placeOnArrival = useRef(useElementScrollRestoration({ getElement: () => window }));
  useEffect(() => placeOnArrival.current && restoreScrollAsPageGrows(placeOnArrival.current), []);
  useEffect(
    () =>
      router.subscribe("onBeforeLoad", ({ fromLocation }) => {
        if (!fromLocation) return;
        const key = entryKeyOf(fromLocation);
        keptViews.delete(key);
        keptViews.set(key, view);
        const [oldest] = keptViews.keys();
        if (keptViews.size > MAX_KEPT_VIEWS && oldest !== undefined) keptViews.delete(oldest);
      }),
    [router, view],
  );
  return view;
}
