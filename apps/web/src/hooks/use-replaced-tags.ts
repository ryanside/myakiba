import { useLayoutEffect } from "react";
import { useRouter } from "@tanstack/react-router";

/**
 * The HTML's `data-site` tags describe the whole site, for a page that sets none of its own. The router only adds
 * tags, and a crawler reads the first of a kind, so each one the page sets takes the HTML's away.
 */
export function useReplacedTags() {
  const router = useRouter();

  useLayoutEffect(() => {
    const drop = () => {
      const set = new Set<unknown>(
        router.state.matches.flatMap(({ meta = [], links = [] }) => [
          ...meta.map((tag) => tag?.name ?? tag?.property),
          ...links.map((tag) => tag?.rel),
        ]),
      );
      for (const tag of document.head.querySelectorAll("[data-site]")) {
        const kind = ["name", "property", "rel"].find((name) => tag.hasAttribute(name));
        if (kind !== undefined && set.has(tag.getAttribute(kind))) tag.remove();
      }
    };
    drop();
    return router.subscribe("onRendered", drop);
  }, [router]);
}
