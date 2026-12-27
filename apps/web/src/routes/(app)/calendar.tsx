import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { preload, preloadPage, useRead } from "@/data/client";
import { calendar, monthOf } from "@/data/resources/calendar";
import { calendarSearchSchema } from "@myakiba/contracts/calendar/schema";
import type { CalendarQuery, CalendarSearch } from "@myakiba/contracts/calendar/schema";
import { CalendarFilters } from "@/components/calendar/calendar-filters";
import { CalendarMonthGrid } from "@/components/calendar/calendar-month-grid";
import { CalendarMonthMoney } from "@/components/calendar/calendar-month-money";
import { CalendarReleasePanel } from "@/components/calendar/calendar-release-list";
import { NO_WISHLIST_RELEASES } from "@/components/calendar/calendar-releases";
import { CalendarToolbar } from "@/components/calendar/calendar-toolbar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { PageHeader } from "@/components/page-header";
import { shownMessageOf } from "@/data/api";
import { YEARS_AHEAD } from "@/lib/date-display";
import { readSearch } from "@/lib/read-search";

const CALENDAR_MIN_YEAR = 2000;
const NO_DAYS: ReadonlySet<number> = new Set();

function calendarQueryOf(search: CalendarSearch, now: Date): CalendarQuery {
  const current = monthOf(now);
  return {
    view: search.view ?? "items",
    month: search.month ?? current.month,
    year: search.year ?? current.year,
    paid: search.paid,
  };
}

export const Route = createFileRoute("/(app)/calendar")({
  validateSearch: (search) => readSearch(calendarSearchSchema, search),
  loaderDeps: ({ search: { view, month, year, paid, wishlist } }) => ({
    view,
    month,
    year,
    paid,
    wishlist,
  }),
  loader: ({ context: { queryClient }, cause, deps }) =>
    preloadPage(cause, () => {
      const query = calendarQueryOf(deps, new Date());
      return [
        preload(queryClient, calendar.view, query),
        preload(queryClient, calendar.money, query),
        ...(deps.wishlist ? [preload(queryClient, calendar.wishlist, query)] : []),
      ];
    }),
  component: RouteComponent,
  head: () => ({
    meta: [
      { name: "description", content: "your release calendar" },
      { title: "Calendar - myakiba" },
    ],
  }),
});

function RouteComponent(): ReactNode {
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const { currency, locale } = useUserPreferences();

  const now = useMemo(() => new Date(), []);
  const query = calendarQueryOf(search, now);
  const { view, month, year, paid } = query;
  const showsWishlist = search.wishlist === true;
  const searchDays = search.days;
  const days = useMemo<readonly number[]>(() => searchDays ?? [], [searchDays]);

  const selectedDaysSet = useMemo<ReadonlySet<number>>(() => new Set(days), [days]);
  const showsDayGrid = !useIsMobile();

  const updateSearch = useCallback(
    (patch: CalendarSearch): void => {
      const next = { view, month, year, days, paid, wishlist: showsWishlist, ...patch };
      const nextDays = next.month === month && next.year === year ? next.days : [];

      navigate({
        search: {
          view: next.view === "items" ? undefined : next.view,
          month: next.month,
          year: next.year,
          days: nextDays.length > 0 ? [...nextDays] : undefined,
          paid: next.paid,
          wishlist: next.wishlist || undefined,
        },
        replace: next.view === view,
        resetScroll: false,
      });
    },
    [navigate, view, month, year, days, paid, showsWishlist],
  );

  const setView = useCallback(
    (nextView: string): void => {
      if (nextView !== "items" && nextView !== "orders") return;
      updateSearch({ view: nextView });
    },
    [updateSearch],
  );

  const shiftMonth = useCallback(
    (delta: number): void => {
      const base = new Date(year, month - 1 + delta, 1);
      updateSearch({ month: base.getMonth() + 1, year: base.getFullYear() });
    },
    [updateSearch, month, year],
  );

  const toggleDay = useCallback(
    (day: number): void => {
      const next = selectedDaysSet.has(day)
        ? days.filter((d) => d !== day)
        : [...days, day].toSorted((a, b) => a - b);
      updateSearch({ days: next });
    },
    [updateSearch, days, selectedDaysSet],
  );

  const viewRead = useRead(calendar.view, query);
  const { data, isPending } = viewRead;
  const money = useRead(calendar.money, query);
  const wishlistRead = useRead(calendar.wishlist, query, { enabled: showsWishlist });
  const wishlist = (showsWishlist && wishlistRead.data) || NO_WISHLIST_RELEASES;
  const unloaded = [viewRead, money, ...(showsWishlist ? [wishlistRead] : [])].find(
    (read) => read.isLoadingError,
  );

  const yearOptions = useMemo(() => {
    const currentYear = now.getFullYear();
    const start = CALENDAR_MIN_YEAR;
    const end = currentYear + YEARS_AHEAD;
    const set = new Set<number>();
    for (let y = start; y <= end; y += 1) set.add(y);
    set.add(year);
    return [...set].toSorted((a, b) => a - b);
  }, [now, year]);

  return (
    <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <PageHeader title="Calendar" />
        <div className="min-w-0 flex-1">
          <CalendarToolbar
            view={view}
            month={month}
            year={year}
            yearOptions={yearOptions}
            onShiftMonth={shiftMonth}
            onChangeMonth={(nextMonth) => updateSearch({ month: nextMonth })}
            onChangeYear={(nextYear) => updateSearch({ year: nextYear })}
            onChangeView={setView}
          />
        </div>
      </div>

      <div className="@container">
        {/* The width alone decides whether these share a row, because the amounts change with the month. */}
        <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:gap-x-6">
          <CalendarMonthMoney
            money={money.data}
            isPending={money.isPending}
            currency={currency}
            locale={locale}
          />
          <div className="sm:self-end @3xl:ml-auto @3xl:self-auto">
            <CalendarFilters
              paid={paid}
              showsWishlist={showsWishlist}
              onChangePaid={(nextPaid) => updateSearch({ paid: nextPaid })}
              onChangeShowsWishlist={(nextShows) => updateSearch({ wishlist: nextShows })}
            />
          </div>
        </div>
      </div>

      {unloaded && (
        <div className="animate-data-in rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          Failed to load calendar: {shownMessageOf(unloaded.error)}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {showsDayGrid && (
          <div className="flex min-w-0 flex-col gap-3">
            <CalendarMonthGrid
              data={data}
              wishlist={wishlist}
              isLoading={isPending}
              month={month}
              year={year}
              selectedDays={selectedDaysSet}
              onToggleDay={toggleDay}
            />
          </div>
        )}
        <div className="flex min-w-0 flex-col xl:h-0 xl:min-h-full xl:overflow-hidden">
          <CalendarReleasePanel
            data={data}
            wishlist={wishlist}
            paid={paid}
            isPending={isPending || wishlistRead.isLoading}
            view={view}
            selectedDays={showsDayGrid ? selectedDaysSet : NO_DAYS}
            currency={currency}
            locale={locale}
          />
        </div>
      </div>
    </div>
  );
}
