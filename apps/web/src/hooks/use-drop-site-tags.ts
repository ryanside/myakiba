import { useLayoutEffect } from "react";
import { useRouter } from "@tanstack/react-router";

export function useDropSiteTags() {
  const router = useRouter();

  useLayoutEffect(
    () =>
      router.subscribe("onRendered", () => {
        const links = router.state.matches.flatMap((match) => match.links ?? []);
        const pageHasOwnAddress = links.some((link) => link?.rel === "canonical");
        if (!pageHasOwnAddress) return;
        for (const siteTag of document.head.querySelectorAll("[data-site]")) siteTag.remove();
      }),
    [router],
  );
}
