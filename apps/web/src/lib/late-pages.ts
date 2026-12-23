import type { AnyRouter, RouterHistory } from "@tanstack/react-router";
import { reportDefect } from "@/lib/as-panic";

/**
 * The homepage starts with a router that knows the homepage alone. A click, a hover or the Back button that
 * asks it for another page waits here while `add` gives the router the rest of the app. Returns the call
 * that adds the pages, which adds them once.
 */
export function addPagesLate(router: AnyRouter, add: () => Promise<void>): () => Promise<void> {
  const history: RouterHistory = router.history;
  const preloadKnown = router.preloadRoute;
  let adding: Promise<void> | undefined;
  let clicked: string | undefined;

  const addOnce = async () => {
    try {
      await add();
    } catch (error) {
      adding = undefined;
      throw error;
    }
    router.preloadRoute = preloadKnown;
    stopWaiting();
  };
  const pages = () => {
    adding ??= addOnce();
    return adding;
  };

  router.preloadRoute = async (options) => {
    try {
      await pages();
    } catch {
      // The click asks again, and reports it.
      return;
    }
    return preloadKnown(options);
  };

  const stopWaiting = history.block({
    enableBeforeUnload: false,
    blockerFn: async ({ nextLocation: { pathname, href }, action }) => {
      if (pathname === "/") return false;
      // The first of two clicks on one link opens it.
      if (action === "PUSH" && clicked === href) return true;
      clicked = href;
      try {
        await pages();
        return false;
      } catch (error) {
        reportDefect(error);
        openInBrowser(href);
        return new Promise<boolean>(() => {});
      }
    },
  });

  return pages;
}

/** Leaves the page to the browser, which gets the files of the version that is live now. */
function openInBrowser(href: string) {
  const { location } = window;
  // The Back button has changed the address already.
  if (href === `${location.pathname}${location.search}${location.hash}`) location.reload();
  else location.assign(href);
}
