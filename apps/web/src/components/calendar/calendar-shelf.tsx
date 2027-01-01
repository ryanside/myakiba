import type { ReactNode } from "react";
import type {
  CalendarMonth,
  CalendarQuery,
  CalendarView,
} from "@myakiba/contracts/calendar/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import { AddLink } from "@/components/add/add-link";
import { MediaCardSkeleton } from "@/components/media-tile";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { MONTH_NAMES, releaseCalendarOrder, releaseGroupCaption } from "@/lib/date-display";
import { CalendarItemCard, CalendarOrderCard, PORTRAIT_CLASS_NAME } from "./calendar-cards";
import { CalendarLoadError } from "./calendar-load-error";
import { monthIndex } from "./calendar-months";
import { cn } from "@/lib/utils";
import { groupByReleaseDate } from "./calendar-releases";
import type { CalendarRelease } from "./calendar-releases";
import { useMonthReleases } from "./use-month-releases";

const PREVIEW_CARDS = 5;
const CARDS_CLASS_NAME = "grid grid-cols-2 gap-x-2.5 gap-y-5 @md:flex @md:flex-wrap @md:gap-x-3.5";
const CARD_CLASS_NAME = "min-w-0 @md:w-35";

interface MonthShelfProps {
  readonly releases: readonly CalendarRelease[];
  readonly isPending: boolean;
  readonly emptyText: string;
  readonly selectedDays: ReadonlySet<number>;
  readonly nearest: CalendarMonth | undefined;
  readonly hasNoReleases: boolean;
  readonly query: CalendarQuery;
  readonly showsWishlist: boolean;
  readonly onGoTo: (month: CalendarMonth) => void;
}

export function MonthShelf({
  releases,
  isPending,
  emptyText,
  selectedDays,
  nearest,
  hasNoReleases,
  query,
  showsWishlist,
  onGoTo,
}: MonthShelfProps): ReactNode {
  if (isPending) return <CalendarShelfSkeleton view={query.view} />;
  if (releases.length === 0) {
    if (hasNoReleases) return <NoReleases view={query.view} paid={query.paid} />;
    return (
      <div className="flex flex-col gap-5">
        <p className="animate-data-in text-sm text-muted-foreground">{emptyText}</p>
        {nearest && (
          <NearestReleases
            nearest={nearest}
            query={query}
            showsWishlist={showsWishlist}
            onGoTo={onGoTo}
          />
        )}
      </div>
    );
  }
  const shown =
    selectedDays.size === 0
      ? releases
      : releases.filter(
          ({ date }) =>
            date.precision === "day" && selectedDays.has(Number(date.start.slice(8, 10))),
        );
  if (shown.length > 0) return <CalendarShelf releases={shown} />;
  return (
    <p className="animate-data-in text-sm text-muted-foreground">
      {query.view === "items"
        ? "No releases on the selected days"
        : "No orders on the selected days"}
    </p>
  );
}

function CalendarShelf({ releases }: { readonly releases: readonly CalendarRelease[] }): ReactNode {
  const { currency, locale } = useUserPreferences();
  return (
    <div className="@container">
      {/* A narrow shelf puts two cards side by side whatever their dates, so each card says its own. */}
      <ol className="animate-data-in grid grid-cols-2 gap-x-2.5 gap-y-6 @md:flex @md:flex-wrap @md:gap-x-8 @md:gap-y-7">
        {groupByReleaseDate(releases, ({ date }) => date).map(([key, date, onDate]) => {
          const caption = releaseGroupCaption(date);
          return (
            <li key={key} className="contents @md:flex @md:flex-col @md:gap-2.5">
              <h2 className="text-sm font-medium whitespace-nowrap @max-md:sr-only">{caption}</h2>
              <ul className="contents @md:flex @md:flex-wrap @md:gap-x-3.5 @md:gap-y-5">
                {onDate.map((release, index) => (
                  <li key={release.key} className={CARD_CLASS_NAME}>
                    <p
                      aria-hidden="true"
                      className={cn(
                        "mb-2.5 truncate text-sm font-medium @max-xs:text-xs/5 @md:hidden",
                        index > 0 && "text-muted-foreground",
                      )}
                    >
                      {caption}
                    </p>
                    <ReleaseCard release={release} currency={currency} locale={locale} />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ReleaseCard({
  release,
  currency,
  locale,
}: {
  readonly release: CalendarRelease;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  return release.kind === "order" ? (
    <CalendarOrderCard order={release.order} currency={currency} locale={locale} />
  ) : (
    <CalendarItemCard item={release.item} wishlisted={release.wishlisted} currency={currency} />
  );
}

function CalendarShelfSkeleton({ view }: { readonly view: CalendarView }): ReactNode {
  return (
    <div className="@container" aria-busy="true">
      <div aria-hidden="true" className="flex flex-col gap-2.5">
        <div className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-20" />
        </div>
        <div className={CARDS_CLASS_NAME}>
          {[0, 1].map((card) => (
            <div key={card} className={CARD_CLASS_NAME}>
              <MediaCardSkeleton
                imageClassName={PORTRAIT_CLASS_NAME}
                textHeight={view === "items" ? "h-15.5" : "h-28.5"}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function NearestReleases({
  nearest: { month, year },
  query,
  showsWishlist,
  onGoTo,
}: Pick<MonthShelfProps, "query" | "showsWishlist" | "onGoTo"> & {
  readonly nearest: CalendarMonth;
}): ReactNode {
  const { releases, isPending, failed } = useMonthReleases(
    { ...query, month, year },
    showsWishlist,
  );
  const isLater = monthIndex({ month, year }) > monthIndex(query);
  const name = `${MONTH_NAMES[month - 1]}${year === query.year ? "" : ` ${year}`}`;
  const first = releases
    .toSorted((a, b) => releaseCalendarOrder(a.date, b.date))
    .slice(0, PREVIEW_CARDS);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-base font-medium">
          {isLater ? "Next up in" : "Most recent in"} {name}
        </h2>
        <Button type="button" variant="secondary" onClick={() => onGoTo({ month, year })}>
          Go to {name}
        </Button>
      </div>
      {failed && <CalendarLoadError error={failed.error} />}
      {isPending ? <CalendarShelfSkeleton view={query.view} /> : <CalendarShelf releases={first} />}
    </div>
  );
}

function NoReleases({
  view,
  paid,
}: {
  readonly view: CalendarView;
  readonly paid: boolean | undefined;
}): ReactNode {
  if (paid !== undefined) {
    const filter = paid ? "paid" : "unpaid";
    return (
      <h2 className="animate-data-in text-base font-medium">
        {view === "items" ? `No ${filter} releases` : `No ${filter} orders with a release date`}
      </h2>
    );
  }
  return (
    <div className="animate-data-in flex flex-col items-start gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">
          {view === "items" ? "No releases yet" : "No orders with a release date"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {view === "items" ? "Items" : "Orders"} show here on their release date.
        </p>
      </div>
      <AddLink search={view === "items" ? undefined : { to: "order-new" }}>Add items</AddLink>
    </div>
  );
}
