import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { entryKeyOf, usePlaceUntilInput } from "@/hooks/scroll-place";

const MAX_KEPT_VIEWS = 20;

const keptViews = new Map<string, unknown>();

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
