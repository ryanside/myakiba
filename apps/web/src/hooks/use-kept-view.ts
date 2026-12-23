import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { entryKeyOf, usePlaceUntilInput } from "@/hooks/scroll-place";

/** The most history entries whose view is kept. The oldest goes first. */
const MAX_KEPT_VIEWS = 20;

const keptViews = new Map<string, unknown>();

/**
 * What a page keeps about its view outside React state, such as which rows are expanded. Back and
 * Forward to the same history entry find the same object again, by the key the router restores
 * scroll with. A new visit starts from `create`. The page's list goes to the
 * scroll place the entry had.
 */
export function useKeptView<View extends object>(create: () => View): View {
  const router = useRouter();
  const view = useMemo(
    () => (keptViews.get(entryKeyOf(router.latestLocation)) as View | undefined) ?? create(),
    [router, create],
  );
  usePlaceUntilInput();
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
