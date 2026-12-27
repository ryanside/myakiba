import { useLayoutEffect } from "react";
import { useRouter } from "@tanstack/react-router";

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
