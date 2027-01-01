import { useMemo } from "react";
import type { CalendarQuery } from "@myakiba/contracts/calendar/schema";
import { useRead } from "@/data/client";
import { calendar } from "@/data/resources/calendar";
import { calendarReleases } from "./calendar-releases";
import type { CalendarRelease } from "./calendar-releases";

const NONE: readonly CalendarRelease[] = [];

export function useMonthReleases(query: CalendarQuery, showsWishlist: boolean) {
  const own = useRead(calendar.view, query);
  const wished = useRead(calendar.wishlist, query, { enabled: showsWishlist });
  const { data } = own;
  const wishlist = showsWishlist ? wished.data : undefined;
  const releases = useMemo(
    () => (data ? calendarReleases(data, wishlist ?? []) : NONE),
    [data, wishlist],
  );
  const failed = [own, ...(showsWishlist ? [wished] : [])].find((read) => read.isLoadingError);
  return {
    releases,
    isPending: !failed && (!data || (wished.isLoading && releases.length === 0)),
    failed,
  };
}
