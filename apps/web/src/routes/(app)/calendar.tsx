import { useCallback, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { preload, preloadPage, useRead } from "@/data/client";
import { calendar, monthOf } from "@/data/resources/calendar";
import { calendarSearchSchema } from "@myakiba/contracts/calendar/schema";
import type {
  CalendarMonthsQuery,
  CalendarQuery,
  CalendarSearch,
  CalendarView,
} from "@myakiba/contracts/calendar/schema";
import { CalendarDayPicker } from "@/components/calendar/calendar-day-picker";
import { CalendarFilters } from "@/components/calendar/calendar-filters";
import { CalendarHeader } from "@/components/calendar/calendar-header";
import { CalendarLoadError } from "@/components/calendar/calendar-load-error";
import { CalendarMonthLine } from "@/components/calendar/calendar-month-line";
import { monthsAround } from "@/components/calendar/calendar-months";
import { MonthShelf } from "@/components/calendar/calendar-shelf";
import { CalendarYearStrip } from "@/components/calendar/calendar-year-strip";
import { useMonthReleases } from "@/components/calendar/use-month-releases";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToday } from "@/hooks/use-today";
import { useUserPreferences } from "@/hooks/use-user-preferences";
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

const monthsQueryOf = ({ view, paid, wishlist }: CalendarSearch): CalendarMonthsQuery => ({
  view: view ?? "items",
  paid,
  wishlist,
});

function emptyMonthText(view: CalendarView, paid: boolean | undefined): string {
  let filter = "";
  if (paid !== undefined) filter = paid ? "paid " : "unpaid ";
  return view === "items"
    ? `Nothing ${filter}releasing this month`
    : `No ${filter}orders releasing this month`;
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
        preload(queryClient, calendar.months, monthsQueryOf(deps)),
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
  const showsDayPicker = !useIsMobile();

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

  const current = monthOf(new Date(`${useToday()}T00:00`));
  const money = useRead(calendar.money, query);
  const months = useRead(calendar.months, monthsQueryOf(search));
  const { releases, isPending, failed } = useMonthReleases(query, showsWishlist);
  const around = useMemo(
    () => monthsAround(months.data ?? [], { month, year }),
    [months.data, month, year],
  );
  const unloaded = failed ?? [money, months].find((read) => read.isLoadingError);
  const isEmptyMonth = !isPending && releases.length === 0;
  const yearStrip = useRef<HTMLDivElement>(null);
  const hasNoReleases = months.data?.length === 0;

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
    <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <CalendarHeader
          shown={query}
          view={view}
          yearOptions={yearOptions}
          isCurrentMonth={month === current.month && year === current.year}
          filters={
            <CalendarFilters
              paid={paid}
              showsWishlist={showsWishlist}
              onChangePaid={(nextPaid) => updateSearch({ paid: nextPaid })}
              onChangeShowsWishlist={(nextShows) => updateSearch({ wishlist: nextShows })}
            />
          }
          onShiftMonth={shiftMonth}
          onChangeYear={(nextYear) => updateSearch({ year: nextYear })}
          onShowToday={() => updateSearch(current)}
          onChangeView={setView}
        />
        <CalendarMonthLine
          money={money.data}
          isPending={money.isPending}
          currency={currency}
          locale={locale}
        />
      </div>

      <CalendarYearStrip
        ref={yearStrip}
        months={around.year}
        isLoaded={months.data !== undefined}
        shownMonth={month}
        countsOrders={view === "orders" && !showsWishlist}
        onChangeMonth={(nextMonth) => updateSearch({ month: nextMonth })}
      />

      {unloaded && <CalendarLoadError error={unloaded.error} />}

      <div className="@container pt-2">
        <div className="flex flex-col gap-8 @min-[40rem]:flex-row @min-[60rem]:gap-12">
          {showsDayPicker && (
            <div className="top-6 shrink-0 self-start @min-[40rem]:sticky">
              <CalendarDayPicker
                shown={query}
                releases={releases}
                selectedDays={selectedDaysSet}
                onToggleDay={toggleDay}
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            {failed && isEmptyMonth ? null : (
              <MonthShelf
                releases={releases}
                isPending={isPending || (isEmptyMonth && months.isPending)}
                emptyText={emptyMonthText(view, paid)}
                selectedDays={showsDayPicker ? selectedDaysSet : NO_DAYS}
                nearest={around.next ?? around.previous}
                hasNoReleases={hasNoReleases}
                query={query}
                showsWishlist={showsWishlist}
                onGoTo={(nearest) => {
                  updateSearch(nearest);
                  // "Go to April" goes away with the empty month, and would take the focus with it.
                  yearStrip.current?.querySelectorAll("button")[nearest.month - 1]?.focus();
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
