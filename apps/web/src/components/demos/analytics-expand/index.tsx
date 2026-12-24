import { Fragment } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ANALYTICS_SECTIONS } from "@myakiba/contracts/shared/constants";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { sectionLabel } from "@/components/analytics/section-utils";
import { Bar, Collapse, Row, Stage, Text, Window } from "@/components/stageshow/kit";
import type { Act, Layout } from "@/components/stageshow/kit";
import { ExpandIcon, SortDescendingIcon, UnsortedIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { DemoProps } from "../demo-props";
import {
  MIKU_BIRTHDAY,
  MIKU_BLUE_ARCHIVE,
  MIKU_MAGICAL,
  MIKU_MANEKI,
  MIKU_RACING,
  MIKU_SHAOHUA,
  MIKU_V3,
  MIKU_WEDDING,
} from "../items";
import { useHalfStage } from "../use-half-stage";
import "./analytics-expand.css";

// Analytics, Characters: one character's row opens in place. The rows below are
// carried down by the opening space, the owned figures resolve from their
// skeleton tiles in a stagger, and the relationships resolve with them. The
// pointer opens their Artists tab, then closes the row, the cause of the reset.
//
// Real strings: the section title, the column headers, the ranked rows (the
// subject), "Items for", and the relationship tabs with their rows. A narrow
// tile has no room for the tabs and shows its first artist.

type State = {
  open: boolean;
  panel: boolean;
  items: boolean;
  related: boolean;
  artists: boolean;
};

const initial: State = {
  open: false,
  panel: false,
  items: false,
  related: false,
  artists: false,
};
const poster: State = { open: true, panel: true, items: true, related: true, artists: true };

interface Ranked {
  readonly name: string;
  readonly count: number;
  readonly spent: string;
}

const CHARACTERS: readonly Ranked[] = [
  { name: "Hatsune Miku", count: 14, spent: "$2,486.00" },
  { name: "Kaname Madoka", count: 11, spent: "$1,932.50" },
  { name: "Makise Kurisu", count: 9, spent: "$1,610.00" },
  { name: "Kasane Teto", count: 7, spent: "$1,148.00" },
  { name: "Yae Miko", count: 6, spent: "$972.00" },
  { name: "Saya", count: 5, spent: "$846.50" },
  { name: "Megurine Luka", count: 4, spent: "$618.00" },
  { name: "Kagamine Rin", count: 3, spent: "$455.00" },
];

const FIGURES = [
  MIKU_V3.src,
  MIKU_BIRTHDAY.src,
  MIKU_MANEKI.src,
  MIKU_BLUE_ARCHIVE.src,
  MIKU_WEDDING.src,
  MIKU_SHAOHUA.src,
] as const;

interface Related {
  readonly name: string;
  readonly count: number;
  readonly previews: readonly string[];
}

// Who made those figures: the sculptor of the first three, then two illustrators
const ARTISTS: readonly Related[] = [
  {
    name: "Hiroshi (Sakurazensen)",
    count: 3,
    previews: [MIKU_V3.src, MIKU_BLUE_ARCHIVE.src, MIKU_WEDDING.src],
  },
  { name: "Rella", count: 1, previews: [MIKU_BIRTHDAY.src] },
  { name: "ASK", count: 1, previews: [MIKU_SHAOHUA.src] },
];

// The tab a character opens on
const CLASSIFICATIONS: readonly Related[] = [
  { name: "Nendoroid", count: 2, previews: [MIKU_RACING.src, MIKU_MAGICAL.src] },
];

const TABS = ANALYTICS_SECTIONS.filter((section) => section !== "characters");

const PHONE = { width: 358, height: 400 };

// Where the pointer rests between loops: empty row surface, near the chevron.
const REST = { wide: { x: 260, y: 212 }, compact: { x: 220, y: 160 } } as const;
// Where it waits while the opened row is read: the blank end of "Items for".
const READ = { wide: { x: 440, y: 199 }, compact: { x: 250, y: 150 } } as const;

// The figures land a beat after the row opens, the relationships a beat
// after them, the way the two reads come back in the app.
async function script(a: Act<State>): Promise<void> {
  await a.wait(500);
  await a.moveCursor({ at: "expand", x: 0.72, y: 0.7 });
  await a.wait(180);
  a.mark("press");
  await a.click({ at: "expand", x: 0.72, y: 0.7 });
  a.mark("open");
  a.put({ open: true, panel: true });
  await a.wait(260);
  a.mark("items");
  a.put({ items: true, related: true });
  await a.wait(1100);
  if (a.layout === "wide") {
    a.mark("artists");
    await a.moveCursor({ at: "artists", x: 0.6, y: 0.6 }, { duration: 620 });
    await a.wait(140);
    await a.click();
    a.put({ artists: true, related: false });
    await a.wait(240);
    a.put({ related: true });
    await a.wait(900);
  }
  // Off the chevron while the result is read, onto the opened row's blank
  // header line, near where it goes back to close it.
  await a.moveCursor(READ[a.layout], { duration: 800 });
  await a.wait(2300);
  a.mark("close");
  await a.click({ at: "expand", x: 0.72, y: 0.7 });
  a.put({ open: false });
  await a.wait(700);
  // Under the closed row: the next opening loads again from its skeleton.
  await a.snap({ panel: false, items: false, related: false, artists: false });
  await a.moveCursor(REST[a.layout], { duration: 600 });
  await a.wait(300);
}

function Chevron({ open }: { readonly open: boolean }): ReactNode {
  return (
    <span className="mk-analytics-expand-toggle" data-target="expand">
      <span className="mk-analytics-expand-chevron" data-open={open || undefined}>
        <HugeiconsIcon icon={ExpandIcon} size={16} />
      </span>
    </span>
  );
}

function Header({ spent }: { readonly spent: boolean }): ReactNode {
  return (
    <div className="mk-analytics-expand-row mk-analytics-expand-head">
      <span />
      <span>#</span>
      <span className="mk-analytics-expand-sort">
        name
        <HugeiconsIcon icon={UnsortedIcon} size={14} strokeWidth={2} />
      </span>
      <span className="mk-analytics-expand-sort" data-on="">
        count
        <HugeiconsIcon icon={SortDescendingIcon} size={14} strokeWidth={2} />
      </span>
      {spent ? (
        <span className="mk-analytics-expand-sort">
          spent
          <HugeiconsIcon icon={UnsortedIcon} size={14} strokeWidth={2} />
        </span>
      ) : null}
    </div>
  );
}

function Thumb({
  src,
  index,
  shown,
}: {
  readonly src: string;
  readonly index: number;
  readonly shown: boolean;
}): ReactNode {
  return (
    <span className="mk-analytics-expand-thumb" style={{ "--i": index } as CSSProperties}>
      <img src={src} alt="" data-shown={shown || undefined} />
    </span>
  );
}

function RelatedRow({
  row,
  index,
  shown,
  label,
}: {
  readonly row: Related;
  readonly index: number;
  readonly shown: boolean;
  readonly label: string;
}): ReactNode {
  return (
    <li
      className="mk-analytics-expand-rel"
      style={{ "--i": index } as CSSProperties}
      data-shown={shown || undefined}
    >
      <div className="mk-analytics-expand-rel-skeleton" aria-hidden>
        <span className="mk-analytics-expand-rel-lines">
          <Bar w={96} h={8} r={4} tone={2} />
          <Bar w={48} h={6} r={3} tone={2} />
        </span>
        <span className="mk-analytics-expand-previews">
          {[0, 1].map((n) => (
            <span
              key={n}
              className="mk-analytics-expand-preview mk-analytics-expand-preview-empty"
            />
          ))}
        </span>
      </div>
      <Row
        pad={0}
        className="mk-analytics-expand-rel-row"
        title={<Text className="mk-analytics-expand-rel-name">{row.name}</Text>}
        subtitle={
          <Text className="mk-analytics-expand-rel-count">{`${label}${row.count} ${row.count === 1 ? "item" : "items"}`}</Text>
        }
      >
        <span className="mk-analytics-expand-previews">
          {row.previews.map((src) => (
            <span key={src} className="mk-analytics-expand-preview">
              <img src={src} alt="" />
            </span>
          ))}
        </span>
      </Row>
    </li>
  );
}

function Expanded({
  state,
  layout,
}: {
  readonly state: State;
  readonly layout: Layout;
}): ReactNode {
  const compact = layout === "compact";
  const figures = compact ? FIGURES.slice(0, 5) : FIGURES;
  const wideRows = state.artists ? ARTISTS : CLASSIFICATIONS;
  const rows = compact ? ARTISTS.slice(0, 1) : wideRows;
  const tab = state.artists ? "artists" : TABS[0];
  return (
    <div className="mk-analytics-expand-panel">
      <div className="mk-analytics-expand-for">
        <span>Items for </span>
        <b>{CHARACTERS[0]?.name}</b>
      </div>
      <div className="mk-analytics-expand-panel-body">
        <div className="mk-analytics-expand-thumbs">
          {figures.map((src, i) => (
            <Thumb key={src} src={src} index={i} shown={state.items} />
          ))}
        </div>
        <div className="mk-analytics-expand-related">
          {compact ? null : (
            <div className="mk-analytics-expand-tabs">
              {TABS.map((section) => (
                <span
                  key={section}
                  className="mk-analytics-expand-tab"
                  data-on={section === tab || undefined}
                  data-target={section === "artists" ? "artists" : undefined}
                >
                  {sectionLabel(section)}
                </span>
              ))}
            </div>
          )}
          <ul className="mk-analytics-expand-rels">
            {rows.map((row, i) => (
              <RelatedRow
                key={row.name}
                row={row}
                index={i}
                shown={state.related}
                label={compact ? "Artist · " : ""}
              />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Table({
  state,
  layout,
  half,
}: {
  readonly state: State;
  readonly layout: Layout;
  readonly half: boolean;
}): ReactNode {
  // A phone has no room for the last column.
  const spent = half || layout === "wide";
  return (
    <div className="mk-analytics-expand-table">
      <Header spent={spent} />
      {CHARACTERS.map((character, i) => (
        <Fragment key={character.name}>
          <div
            className="mk-analytics-expand-row"
            data-target={i === 0 ? "row" : undefined}
            data-open={(i === 0 && state.open) || undefined}
          >
            {i === 0 ? <Chevron open={state.open} /> : <ChevronQuiet />}
            <span className="mk-analytics-expand-rank">{i + 1}</span>
            <span className="mk-analytics-expand-name">{character.name}</span>
            <span className="mk-analytics-expand-num">{character.count}</span>
            {spent ? <span className="mk-analytics-expand-num">{character.spent}</span> : null}
          </div>
          {i === 0 ? (
            <Collapse open={state.open}>
              {state.panel ? <Expanded state={state} layout={layout} /> : <span />}
            </Collapse>
          ) : null}
        </Fragment>
      ))}
    </div>
  );
}

function ChevronQuiet(): ReactNode {
  return (
    <span className="mk-analytics-expand-toggle" aria-hidden>
      <span className="mk-analytics-expand-chevron">
        <HugeiconsIcon icon={ExpandIcon} size={16} />
      </span>
    </span>
  );
}

export function AnalyticsExpandDemo({ theme }: DemoProps): ReactNode {
  const { half, compact } = useHalfStage(PHONE);
  return (
    <Stage<State>
      width={960}
      height={440}
      compact={compact}
      initial={initial}
      poster={poster}
      script={script}
      play="loop"
      theme={theme}
      cursor={{ at: REST }}
      className={cn("look-myakiba mk-analytics-expand", half && "mk-analytics-expand-half")}
    >
      {(state, _rect, layout) => (
        <div className="mk-analytics-expand-mask">
          <Window
            className="mk-analytics-expand-window"
            title={layout === "compact" ? "Characters" : undefined}
            body={{ "data-crop": true }}
          >
            <div className="mk-analytics-expand-content">
              {layout === "compact" ? null : (
                <div className="mk-analytics-expand-title">
                  <span>All characters</span>
                  <span className="mk-analytics-expand-search">
                    <HugeiconsIcon icon={Search01Icon} size={14} />
                    Search
                  </span>
                </div>
              )}
              <Table state={state} layout={layout} half={half} />
            </div>
          </Window>
        </div>
      )}
    </Stage>
  );
}
