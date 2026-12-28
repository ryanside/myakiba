import type { AnyRouter, RouterHistory } from "@tanstack/react-router";
import { reportDefect } from "@/lib/as-panic";

export function addPagesLate(router: AnyRouter, add: () => Promise<void>): () => Promise<void> {
  const history: RouterHistory = router.history;
  const preloadKnown = router.preloadRoute;
  let adding: Promise<void> | undefined;
  let awaitedHref: string | undefined;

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
      return;
    }
    return preloadKnown(options);
  };

  const stopWaiting = history.block({
    enableBeforeUnload: false,
    blockerFn: async ({ nextLocation: { pathname, href }, action }) => {
      if (pathname === "/") return false;
      if (action === "PUSH" && awaitedHref === href) return true;
      awaitedHref = href;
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

function openInBrowser(href: string) {
  const { location } = window;
  const addressAlreadyChanged = href === `${location.pathname}${location.search}${location.hash}`;
  if (addressAlreadyChanged) location.reload();
  else location.assign(href);
}
