import { format } from "date-fns";
import type { ReactNode } from "react";
import { StarIcon } from "@/components/icons/star-icon";
import { Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout } from "@/components/stageshow/kit";
import { getCategoryColor } from "@/lib/category-colors";
import { DisclosureIcon, NextIcon, PreviousIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { DemoProps } from "../demo-props";
import {
  KURISU,
  MADOKA,
  MIKU_BIRTHDAY,
  MIKU_BLUE_ARCHIVE,
  MIKU_MAGICAL,
  MIKU_MANEKI,
  MIKU_ORANGE,
  MIKU_RACING,
  MIKU_SHAOHUA,
  MIKU_V3,
  MIKU_WEDDING,
  SAYA,
  SOEJIMA,
  TETO,
  priceOf,
} from "../items";
import type { DemoItem } from "../items";
import "../thumb.css";
import "./release-calendar.css";

type State = { readonly month: number; readonly day: number | null };

const initial: State = { month: 4, day: null };

interface Release extends DemoItem {
  readonly month: number;
  readonly day: number;
  readonly paid: boolean;
}

const YEAR = 2027;
const RELEASES: readonly Release[] = [
  { month: 1, day: 22, paid: true, ...MIKU_V3 },
  { month: 2, day: 12, paid: true, ...MIKU_RACING },
  { month: 4, day: 9, paid: true, ...MIKU_WEDDING },
  { month: 4, day: 15, paid: true, ...MIKU_MAGICAL },
  { month: 4, day: 15, paid: true, ...TETO },
  { month: 4, day: 28, paid: false, ...KURISU },
  { month: 5, day: 7, paid: true, ...MIKU_ORANGE },
  { month: 5, day: 20, paid: false, ...MIKU_BIRTHDAY },
  { month: 7, day: 15, paid: false, ...MIKU_MANEKI },
  { month: 7, day: 30, paid: false, ...MIKU_SHAOHUA },
  { month: 9, day: 2, paid: false, ...SAYA },
  { month: 9, day: 16, paid: false, ...MADOKA },
  { month: 9, day: 24, paid: true, ...SOEJIMA },
  { month: 9, day: 24, paid: false, ...MIKU_BLUE_ARCHIVE },
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = Array.from({ length: 12 }, (_, index) => {
  const month = index + 1;
  return {
    month,
    name: format(new Date(YEAR, index, 1), "MMM"),
    releases: RELEASES.filter((release) => release.month === month),
  };
});

const captionOf = ({ month, day }: Release) => format(new Date(YEAR, month - 1, day), "EEE, MMM d");
const totalOf = (releases: readonly Release[]) =>
  priceOf({ cents: releases.reduce((sum, { cents }) => sum + cents, 0) });

const REST = {
  wide: { x: 264, y: 540 },
  compact: { x: 334, y: 102 },
} as const;

async function press(a: Act<State>, target: string, patch: Partial<State>): Promise<void> {
  a.mark(target);
  await a.moveCursor({ at: target, x: 0.62, y: 0.62 });
  await a.wait(140);
  await a.click();
  a.put(patch);
}

async function pickDay(a: Act<State>): Promise<void> {
  await a.wait(1400);
  await press(a, "month-9", { month: 9 });
  await a.wait(1900);
  await press(a, "day-24", { day: 24 });
  await a.wait(2400);
  await press(a, "month-4", initial);
  await a.wait(900);
  await a.moveCursor(REST.wide, { duration: 700 });
  await a.wait(900);
}

async function stepMonths(a: Act<State>): Promise<void> {
  await a.wait(900);
  await press(a, "next", { month: 5 });
  await a.wait(2400);
  await press(a, "month-7", { month: 7 });
  await a.wait(2400);
  await press(a, "month-4", initial);
  await a.wait(900);
  await a.moveCursor(REST.compact, { duration: 700 });
  await a.wait(1200);
}

const script = (a: Act<State>) => (a.layout === "wide" ? pickDay(a) : stepMonths(a));

function Pills({ labels }: { readonly labels: readonly string[] }): ReactNode {
  return (
    <span className="flex items-center gap-0.5 rounded-full bg-muted p-0.5 text-sm font-medium text-muted-foreground">
      {labels.map((label, index) => (
        <span
          key={label}
          className={cn(
            "flex h-7 items-center rounded-full px-3",
            index === 0 && "bg-background text-foreground shadow-xs dark:bg-input",
          )}
        >
          {label}
        </span>
      ))}
    </span>
  );
}

function Header({ month, layout }: { readonly month: number; readonly layout: Layout }): ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span
        className={cn(
          "flex h-9 items-center gap-1.5 page-title",
          layout === "wide" ? "min-w-50" : "min-w-38",
        )}
      >
        <span>{format(new Date(YEAR, month - 1, 1), "MMMM")}</span>
        <span className="flex items-center gap-2 text-muted-foreground tabular-nums">
          {YEAR}
          <DisclosureIcon className="size-4" />
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="flex size-7 items-center justify-center">
          <PreviousIcon className="size-4" />
        </span>
        <span
          data-target="next"
          className="flex size-7 items-center justify-center rounded-full data-hover:bg-muted"
        >
          <NextIcon className="size-4" />
        </span>
        <span className="flex h-7 items-center rounded-full bg-muted px-3 text-[0.8125rem] font-medium">
          Today
        </span>
      </span>
      <span className="flex grow items-center justify-end gap-2 in-data-[layout=compact]:justify-start">
        <Pills labels={["All", "Paid", "Unpaid"]} />
        <span className="flex h-8 items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium">
          <StarIcon className="size-4" />
          Wishlist
        </span>
        {layout === "wide" && <Pills labels={["Items", "Orders"]} />}
      </span>
    </div>
  );
}

function MoneyLine({ releases }: { readonly releases: readonly Release[] }): ReactNode {
  return (
    <div className="mt-1.5 flex gap-4 text-sm leading-5 text-muted-foreground">
      <span>
        Order Total{" "}
        <span className="font-medium text-foreground tabular-nums">{totalOf(releases)}</span>
      </span>
      <span>
        Unpaid Costs{" "}
        <span className="font-medium text-foreground tabular-nums">
          {totalOf(releases.filter(({ paid }) => !paid))}
        </span>
      </span>
    </div>
  );
}

function YearStrip({
  shown,
  layout,
}: {
  readonly shown: number;
  readonly layout: Layout;
}): ReactNode {
  const wide = layout === "wide";
  return (
    <div className={cn("grid gap-1", wide ? "mt-5 grid-cols-12" : "mt-4 grid-cols-6")}>
      {MONTHS.map(({ month, name, releases }) => (
        <div
          key={month}
          data-target={`month-${month}`}
          className={cn(
            "flex min-w-0 flex-col rounded-lg text-sm leading-5 font-medium",
            wide ? "gap-2 px-1.5 py-2" : "h-11 pt-1",
            month === shown ? "bg-muted" : "data-hover:bg-(--row-hover)",
          )}
        >
          <span
            className={cn("flex items-center tabular-nums", wide ? "justify-between" : "flex-col")}
          >
            <span
              className={cn(releases.length === 0 && month !== shown && "text-muted-foreground/80")}
            >
              {name}
            </span>
            {releases.length > 0 && (
              <span className="text-xs leading-4 font-normal text-muted-foreground">
                {releases.length}
              </span>
            )}
          </span>
          {wide && (
            <span className="flex h-5.5 gap-0.5">
              {releases.length === 0 && <span className="h-px w-full self-center bg-border" />}
              {releases.slice(0, 4).map(({ small }) => (
                <span
                  key={small}
                  className="mk-thumb relative h-5.5 w-[15px] overflow-hidden rounded-[4px] bg-muted"
                >
                  <img src={small} alt="" draggable={false} />
                </span>
              ))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function DayPicker({
  month,
  picked,
  releases,
}: {
  readonly month: number;
  readonly picked: number | null;
  readonly releases: readonly Release[];
}): ReactNode {
  const firstWeekday = new Date(YEAR, month - 1, 1).getDay();
  const length = new Date(YEAR, month, 0).getDate();
  return (
    <div className="grid h-fit shrink-0 grid-cols-[repeat(7,--spacing(7.5))] gap-1 text-center text-xs tabular-nums">
      {WEEKDAYS.map((weekday) => (
        <span key={weekday} className="h-6 leading-6 text-muted-foreground">
          {weekday.charAt(0)}
        </span>
      ))}
      {Array.from({ length }, (_, index) => index + 1).map((day) => {
        const isRelease = releases.some((release) => release.day === day);
        return (
          <span
            key={day}
            data-target={isRelease ? `day-${day}` : undefined}
            style={day === 1 ? { gridColumnStart: firstWeekday + 1 } : undefined}
            className={cn(
              "flex size-7.5 items-center justify-center rounded-full",
              !isRelease && "text-muted-foreground",
              isRelease && "bg-muted font-medium",
              day === picked && "bg-primary text-primary-foreground",
            )}
          >
            {day}
          </span>
        );
      })}
    </div>
  );
}

function Card({ release }: { readonly release: Release }): ReactNode {
  return (
    <div className="min-w-0 in-data-[layout=wide]:w-38">
      <div className="mk-thumb relative aspect-4/5 overflow-hidden rounded-xl bg-muted">
        <img src={release.src} alt="" draggable={false} />
      </div>
      <div className="flex flex-col gap-1.5 px-1.5 pt-3">
        <span className="line-clamp-2 min-h-10 text-sm leading-5 font-medium text-pretty">
          {release.title}
        </span>
        <span className="flex gap-2 text-xs leading-4 text-muted-foreground tabular-nums">
          <span style={{ color: getCategoryColor(release.category) }}>{release.category}</span>
          {priceOf(release)}
        </span>
      </div>
    </div>
  );
}

const CAPTION_CLASS_NAME = "mb-2.5 block text-sm leading-5 font-medium whitespace-nowrap";

function Shelf({ releases }: { readonly releases: readonly Release[] }): ReactNode {
  return (
    <div className="flex animate-data-in gap-8">
      {[...Map.groupBy(releases, captionOf)].map(([caption, onDay]) => (
        <div key={caption}>
          <span className={CAPTION_CLASS_NAME}>{caption}</span>
          <div className="flex gap-3.5">
            {onDay.map((release) => (
              <Card key={release.title} release={release} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PhoneShelf({ releases }: { readonly releases: readonly Release[] }): ReactNode {
  return (
    <div className="mt-5 grid animate-data-in grid-cols-2 gap-x-2.5 gap-y-6">
      {releases.map((release) => (
        <div key={release.title} className="min-w-0">
          <span className={CAPTION_CLASS_NAME}>{captionOf(release)}</span>
          <Card release={release} />
        </div>
      ))}
    </div>
  );
}

function WidePage({ month, day }: State): ReactNode {
  const releases = RELEASES.filter((release) => release.month === month);
  const shown = day === null ? releases : releases.filter((release) => release.day === day);
  return (
    <div className="px-6 pt-5 text-foreground">
      <Header month={month} layout="wide" />
      <MoneyLine releases={releases} />
      <YearStrip shown={month} layout="wide" />
      <div className="mt-7 flex gap-12">
        <DayPicker month={month} picked={day} releases={releases} />
        <Shelf key={`${month}-${day}`} releases={shown} />
      </div>
    </div>
  );
}

function PhonePage({ month }: State): ReactNode {
  return (
    <div className="w-[334px] px-4 pt-3.5 text-foreground">
      <Header month={month} layout="compact" />
      <YearStrip shown={month} layout="compact" />
      <PhoneShelf key={month} releases={RELEASES.filter((release) => release.month === month)} />
    </div>
  );
}

export function ReleaseCalendarDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<State>
      width={1080}
      height={620}
      compact={{ below: 560, width: 358, height: 540 }}
      initial={initial}
      poster={initial}
      script={script}
      play="loop"
      theme={theme}
      cursor={{ at: REST }}
      className="look-myakiba mk-release-calendar"
    >
      {(state, _rect, layout) =>
        layout === "wide" ? (
          <Window className="mk-release-calendar-window" body={{ "data-crop": true }}>
            <WidePage {...state} />
          </Window>
        ) : (
          <div className="ss-window mk-release-calendar-window" data-crop>
            <PhonePage {...state} />
          </div>
        )
      }
    </Stage>
  );
}
