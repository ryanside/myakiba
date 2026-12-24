import { format } from "date-fns";
import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Collapse, Row, Stage, Window } from "@/components/stageshow/kit";
import type { Act } from "@/components/stageshow/kit";
import { DisclosureIcon, NextIcon, PreviousIcon } from "@/lib/icons";
import type { DemoProps } from "../demo-props";
import "./release-calendar.css";

// The Calendar page in November 2026. On a desktop the pointer selects one
// release day in the month grid and the list beside it narrows to that day; a
// second day joins it, and the same two days clicked off again are the reset.
// On a phone the page has no grid, so the compact layout shows its list, and the
// pointer steps to the next month and back.

type Month = 11 | 12;
type State = { readonly days: readonly number[]; readonly month: Month };

const initial: State = { days: [], month: 11 };

interface Release {
  readonly day: number;
  readonly image: string;
  readonly title: string;
  readonly category: "Prepainted" | "Plushes" | "Books";
  readonly price: string;
}

const RELEASES: readonly Release[] = [
  {
    day: 3,
    image: "/example-item3.webp",
    title: "Pon Plush",
    category: "Plushes",
    price: "$29.50",
  },
  {
    day: 5,
    image: "/example-item5.webp",
    title: "Akari Labcoat 1/7 Scale",
    category: "Prepainted",
    price: "$249.00",
  },
  {
    day: 7,
    image: "/example-item6.webp",
    title: "Yoru Astra 1/7 Scale",
    category: "Prepainted",
    price: "$198.00",
  },
  {
    day: 11,
    image: "/example-item2.webp",
    title: "Aoi Shirase 1/7 Scale",
    category: "Prepainted",
    price: "$189.99",
  },
  {
    day: 11,
    image: "/example-item3.webp",
    title: "Kiri Plush",
    category: "Plushes",
    price: "$32.00",
  },
  {
    day: 13,
    image: "/example-item4.webp",
    title: "Hanami 1/7 Scale",
    category: "Prepainted",
    price: "$162.70",
  },
  {
    day: 17,
    image: "/example-item7.webp",
    title: "Kaze Fairy 1/7 Scale",
    category: "Prepainted",
    price: "$142.80",
  },
  {
    day: 17,
    image: "/example-item1.webp",
    title: "Tsuki Art Works",
    category: "Books",
    price: "$28.20",
  },
  {
    day: 19,
    image: "/example-item2.webp",
    title: "Nami Stage 1/7 Scale",
    category: "Prepainted",
    price: "$179.00",
  },
  {
    day: 20,
    image: "/example-item6.webp",
    title: "Lumi Kagari 1/6 Scale",
    category: "Prepainted",
    price: "$264.00",
  },
  {
    day: 24,
    image: "/example-item3.webp",
    title: "Momo Plush",
    category: "Plushes",
    price: "$34.50",
  },
  {
    day: 26,
    image: "/example-item1.webp",
    title: "Studio Art Book",
    category: "Books",
    price: "$31.00",
  },
  {
    day: 26,
    image: "/example-item5.webp",
    title: "Rei Workshop 1/8 Scale",
    category: "Prepainted",
    price: "$176.00",
  },
  {
    day: 26,
    image: "/example-item7.webp",
    title: "Sui Wings 1/8 Scale",
    category: "Prepainted",
    price: "$158.00",
  },
  {
    day: 28,
    image: "/example-item4.webp",
    title: "Plum Garden 1/7 Scale",
    category: "Prepainted",
    price: "$205.00",
  },
];

const DECEMBER: readonly Release[] = [
  {
    day: 4,
    image: "/example-item6.webp",
    title: "Hikari Seraph 1/7 Scale",
    category: "Prepainted",
    price: "$264.00",
  },
  {
    day: 10,
    image: "/example-item7.webp",
    title: "Hoshi Bloom 1/7 Scale",
    category: "Prepainted",
    price: "$172.50",
  },
  {
    day: 10,
    image: "/example-item5.webp",
    title: "Yuki Terminal 1/8 Scale",
    category: "Prepainted",
    price: "$158.00",
  },
  {
    day: 18,
    image: "/example-item3.webp",
    title: "Mina Plush",
    category: "Plushes",
    price: "$38.00",
  },
];

const RELEASES_IN = { 11: RELEASES, 12: DECEMBER } as const satisfies Record<
  Month,
  readonly Release[]
>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
// November 2026 starts on a Sunday: five whole weeks, the last ending in December.
const CELLS: readonly { readonly day: number; readonly inMonth: boolean }[] = Array.from(
  { length: 35 },
  (_, i) => (i < 30 ? { day: i + 1, inMonth: true } : { day: i - 29, inMonth: false }),
);

const MAX_THUMBS = 3;

const groupsOf = (releases: readonly Release[]): readonly (readonly [number, Release[]])[] => {
  const map = new Map<number, Release[]>();
  for (const release of releases) {
    const list = map.get(release.day);
    if (list) list.push(release);
    else map.set(release.day, [release]);
  }
  return [...map.entries()].toSorted(([a], [b]) => a - b);
};

// Where the pointer waits: an empty day between the two it will press, or beside a phone's toolbar.
const REST = {
  wide: { x: 398, y: 446 },
  compact: { x: 296, y: 66 },
} as const;
// Where it reads the result from: the empty Saturday after its second day.
const READ = { x: 652, y: 426 } as const;

// Aim in the cell's empty lower right, clear of its number and thumbnails.
const cellAim = (day: number) => ({ at: `day-${day}`, x: 0.8, y: 0.78 });

async function toggle(a: Act<State>, day: number): Promise<void> {
  await a.moveCursor(cellAim(day));
  await a.wait(160);
  await a.click(cellAim(day));
  a.put((s) => ({
    ...s,
    days: s.days.includes(day)
      ? s.days.filter((d) => d !== day)
      : [...s.days, day].toSorted((x, y) => x - y),
  }));
}

async function pickDays(a: Act<State>): Promise<void> {
  await a.wait(900);
  a.mark("first");
  await toggle(a, 11);
  await a.wait(1700);
  a.mark("second");
  await toggle(a, 20);
  await a.moveCursor(READ, { duration: 700 });
  a.mark("hold");
  await a.wait(2300);
  a.mark("reset");
  await toggle(a, 20);
  await a.wait(600);
  await toggle(a, 11);
  await a.wait(500);
  await a.moveCursor(REST.wide, { duration: 800 });
  await a.wait(400);
}

async function stepMonths(a: Act<State>): Promise<void> {
  await a.wait(900);
  for (const month of [12, 11] as const) {
    a.mark(month === 12 ? "next" : "back");
    await a.moveCursor({ at: month === 12 ? "next" : "previous", x: 0.6, y: 0.6 });
    await a.wait(140);
    await a.click();
    a.put({ month });
    await a.wait(2600);
  }
  await a.moveCursor(REST.compact, { duration: 700 });
  await a.wait(1200);
}

function Thumb({ src, className }: { readonly src: string; readonly className: string }) {
  return (
    <span className={className}>
      <img src={src} alt="" draggable={false} />
    </span>
  );
}

function DayCell({
  day,
  inMonth,
  releases,
  selected,
}: {
  readonly day: number;
  readonly inMonth: boolean;
  readonly releases: readonly Release[];
  readonly selected: boolean;
}): ReactNode {
  const count = releases.length;
  return (
    <div
      className="mk-release-calendar-cell"
      data-out={inMonth ? undefined : ""}
      data-selected={selected || undefined}
      data-target={inMonth && count > 0 ? `day-${day}` : undefined}
    >
      <span className="mk-release-calendar-cell-head">
        <span className="mk-release-calendar-day">{day}</span>
        {count > 0 ? <span className="mk-release-calendar-count">{count}</span> : null}
      </span>
      {count === 0 ? null : (
        <span className="mk-release-calendar-stack">
          {releases.slice(0, MAX_THUMBS).map((release) => (
            <Thumb
              key={release.image}
              src={release.image}
              className="mk-release-calendar-stack-thumb"
            />
          ))}
        </span>
      )}
    </div>
  );
}

function MonthGrid({ state }: { readonly state: State }) {
  return (
    <div className="mk-release-calendar-grid">
      <div className="mk-release-calendar-weekdays">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="mk-release-calendar-cells">
        {CELLS.map(({ day, inMonth }) => (
          <DayCell
            key={`${inMonth ? "nov" : "dec"}-${day}`}
            day={day}
            inMonth={inMonth}
            releases={inMonth ? RELEASES.filter((release) => release.day === day) : []}
            selected={inMonth && state.days.includes(day)}
          />
        ))}
      </div>
    </div>
  );
}

function ReleaseRow({ release }: { readonly release: Release }): ReactNode {
  return (
    <Row
      pad={6}
      className="mk-release-calendar-row"
      lead={<Thumb src={release.image} className="mk-release-calendar-thumb" />}
      title={<span className="mk-release-calendar-title">{release.title}</span>}
      subtitle={
        <span className="mk-release-calendar-detail">
          <span className="mk-release-calendar-category" data-category={release.category}>
            {release.category}
          </span>
          <span className="mk-release-calendar-price">{release.price}</span>
        </span>
      }
    />
  );
}

function ReleaseList({ state }: { readonly state: State }) {
  const filtering = state.days.length > 0;
  return (
    <div key={state.month} className="mk-release-calendar-list animate-data-in">
      {groupsOf(RELEASES_IN[state.month]).map(([day, releases]) => {
        const selected = filtering && state.days.includes(day);
        return (
          <Collapse key={day} open={!filtering || selected}>
            <div className="mk-release-calendar-group">
              <span className="mk-release-calendar-label" data-selected={selected || undefined}>
                <span className="mk-release-calendar-label-dot" aria-hidden />
                {format(new Date(2026, state.month - 1, day), "EEE, MMM d")}
              </span>
              <div className="mk-release-calendar-rows">
                {releases.map((release) => (
                  <ReleaseRow key={release.title} release={release} />
                ))}
              </div>
            </div>
          </Collapse>
        );
      })}
    </div>
  );
}

function Header({ month }: { readonly month: Month }): ReactNode {
  return (
    <div className="mk-release-calendar-header">
      <span className="mk-release-calendar-page-title">Calendar</span>
      <span className="mk-release-calendar-toolbar">
        <span className="mk-release-calendar-nav">
          <span className="mk-release-calendar-iconbtn" data-target="previous">
            <HugeiconsIcon icon={PreviousIcon} size={16} strokeWidth={2} />
          </span>
          <span className="mk-release-calendar-select">
            {month === 11 ? "November" : "December"}
            <HugeiconsIcon icon={DisclosureIcon} size={16} />
          </span>
          <span className="mk-release-calendar-select">
            2026
            <HugeiconsIcon icon={DisclosureIcon} size={16} />
          </span>
          <span className="mk-release-calendar-iconbtn" data-target="next">
            <HugeiconsIcon icon={NextIcon} size={16} strokeWidth={2} />
          </span>
        </span>
        <span className="mk-release-calendar-tabs">
          <span data-active="">Items</span>
          <span>Orders</span>
        </span>
      </span>
    </div>
  );
}

function Page({ state, days }: { readonly state: State; readonly days: boolean }): ReactNode {
  return (
    <div className="mk-release-calendar-content">
      <Header month={state.month} />
      <div className="mk-release-calendar-main">
        {days ? <MonthGrid state={state} /> : null}
        <ReleaseList state={state} />
      </div>
    </div>
  );
}

export function ReleaseCalendarDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<State>
      width={1080}
      height={620}
      compact={{ below: 560, width: 358, height: 460 }}
      initial={initial}
      poster={initial}
      script={(a) => (a.layout === "wide" ? pickDays(a) : stepMonths(a))}
      play="loop"
      theme={theme}
      cursor={{ at: REST }}
      className="look-myakiba mk-release-calendar"
    >
      {(state, _rect, layout) =>
        layout === "wide" ? (
          <Window className="mk-release-calendar-window" body={{ "data-crop": true }}>
            <Page state={state} days />
          </Window>
        ) : (
          <div className="ss-window mk-release-calendar-window" data-view="phone" data-crop>
            <Page state={state} days={false} />
          </div>
        )
      }
    </Stage>
  );
}
