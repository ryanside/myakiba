import { useLayoutEffect } from "react";
import { useRouter } from "@tanstack/react-router";

/**
 * The HTML's `data-site` tags describe the whole site, for a page that sets none of its own. The router only adds
 * tags, and a crawler reads the first of a kind, so they go once a page with its own address shows.
 */
export function useReplacedTags() {
  const router = useRouter();

  useLayoutEffect(
    () =>
      router.subscribe("onRendered", () => {
        const links = router.state.matches.flatMap((match) => match.links ?? []);
        if (links.every((link) => link?.rel !== "canonical")) return;
        for (const tag of document.head.querySelectorAll("[data-site]")) tag.remove();
      }),
    [router],
  );
}
