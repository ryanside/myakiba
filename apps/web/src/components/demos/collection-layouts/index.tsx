import type { CSSProperties, ReactNode } from "react";
import {
  Add01Icon,
  DragDropVerticalIcon,
  FilterIcon,
  GridViewIcon,
  Image01Icon,
  LeftToRightListDashIcon,
  Menu01Icon,
  MoreHorizontalIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Stage, Text, Window } from "@/components/stageshow/kit";
import type { Act, Layout } from "@/components/stageshow/kit";
import { UnsortedIcon } from "@/lib/icons";
import type { DemoProps } from "../demo-props";
import { Words } from "../words";
import "./collection-layouts.css";

// Collection, the view toggle: Compact to Gallery and back. Each figure keeps
// its identity across the switch: its row thumbnail grows into its gallery
// tile on a short stagger while the rows' words fade, and on the way back
// every tile flies home to its own row. Nothing cross-fades between two
// layouts: there is one image per figure the whole time.
//
// The Item cell is ItemTitleCell: the title over the MFC number and the
// category, as the app writes them.
//
// Every cell carries words, so the table never reads as loading.

type State = { gallery: boolean };

const initial: State = { gallery: false };
const poster: State = { gallery: true };

interface Figure {
  readonly src: string;
  /** Where a square crop sits on a tall photo: the top, or lower down */
  readonly crop?: "low";
  readonly title: string;
  readonly mfc: string;
  readonly category: "Prepainted" | "Plushes";
  readonly price: string;
  readonly shop: string;
  readonly collected: string;
}

// The same figures carry the same names across the page's demos. The last
// is a second listing of the first figure, its photo cropped lower, far from
// it in the gallery's corner.
const FIGURES: readonly Figure[] = [
  {
    src: "/example-item5.webp",
    title: "Akari Labcoat 1/7 Scale",
    mfc: "1620418",
    category: "Prepainted",
    price: "$189.00",
    shop: "Kumo Hobby",
    collected: "Mar 14, 2026",
  },
  {
    src: "/example-item2.webp",
    title: "Sora 1/4 Scale",
    mfc: "1588207",
    category: "Prepainted",
    price: "$312.50",
    shop: "Hoshi Figures",
    collected: "Feb 27, 2026",
  },
  {
    src: "/example-item6.webp",
    title: "Luna Starling 1/8 Scale",
    mfc: "1541930",
    category: "Prepainted",
    price: "$164.00",
    shop: "Kumo Hobby",
    collected: "Feb 9, 2026",
  },
  {
    src: "/example-item3.webp",
    title: "Momo Plush",
    mfc: "1493316",
    category: "Plushes",
    price: "$32.00",
    shop: "Nagi Store",
    collected: "Jan 30, 2026",
  },
  {
    src: "/example-item4.webp",
    title: "Suiren: Plum Moon Ver. 1/7",
    mfc: "1784203",
    category: "Prepainted",
    price: "$214.99",
    shop: "Hoshi Figures",
    collected: "Jan 18, 2026",
  },
  {
    src: "/example-item7.webp",
    title: "Rin Aokaze 1/7 Scale",
    mfc: "1502274",
    category: "Prepainted",
    price: "$178.00",
    shop: "Nagi Store",
    collected: "Dec 22, 2025",
  },
  {
    src: "/example-item1.webp",
    title: "Hoshizora Stage Ver. 1/7",
    mfc: "1467085",
    category: "Prepainted",
    price: "$226.00",
    shop: "Kumo Hobby",
    collected: "Dec 6, 2025",
  },
  {
    src: "/example-item5.webp",
    crop: "low",
    title: "Akari Labcoat Deluxe Ver.",
    mfc: "1620419",
    category: "Prepainted",
    price: "$208.00",
    shop: "Hoshi Figures",
    collected: "Nov 21, 2025",
  },
];

interface Geometry {
  /** Header and row heights of the compact table */
  readonly head: number;
  readonly row: number;
  /** The thumbnail's left edge inside the content column */
  readonly thumbX: number;
  readonly thumb: number;
  /** The gallery: columns, tile size and gap */
  readonly cols: number;
  readonly tile: number;
  readonly gap: number;
}

const GEOMETRY = {
  wide: { head: 32, row: 52, thumbX: 48, thumb: 32, cols: 4, tile: 210, gap: 8 },
  compact: { head: 32, row: 52, thumbX: 8, thumb: 32, cols: 2, tile: 151, gap: 8 },
} satisfies Record<Layout, Geometry>;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly size: number;
}

function thumbBox(g: Geometry, i: number): Box {
  return { left: g.thumbX, top: g.head + i * g.row + (g.row - g.thumb) / 2, size: g.thumb };
}

function tileBox(g: Geometry, i: number): Box {
  const pitch = g.tile + g.gap;
  return { left: (i % g.cols) * pitch, top: Math.floor(i / g.cols) * pitch, size: g.tile };
}

// Where the pointer waits: the toolbar's empty run beside the view toggle,
// clear of the highlight it is about to move.
const REST = { wide: { x: 600, y: 100 }, compact: { x: 152, y: 86 } } as const;
const AIM = { x: 0.7, y: 0.74 } as const;

async function script(a: Act<State>): Promise<void> {
  await a.wait(1100);
  a.mark("aim");
  await a.moveCursor({ at: "view-gallery", ...AIM });
  await a.wait(160);
  a.mark("press");
  await a.click({ at: "view-gallery", ...AIM });
  a.mark("gallery");
  await a.set({ gallery: true });
  await a.wait(500);
  // Off the toggle while the figures settle into their tiles
  await a.moveCursor(REST[a.layout], { duration: 750 });
  await a.wait(2300);
  a.mark("back");
  await a.click({ at: "view-compact", ...AIM });
  a.mark("compact");
  await a.set({ gallery: false });
  await a.wait(500);
  await a.moveCursor(REST[a.layout], { duration: 750 });
  await a.wait(2000);
}

const MODES = [
  { mode: "compact", icon: LeftToRightListDashIcon },
  { mode: "table", icon: Menu01Icon },
  { mode: "grid", icon: GridViewIcon },
  { mode: "gallery", icon: Image01Icon },
] as const;

function ViewToggle({ gallery }: { readonly gallery: boolean }): ReactNode {
  return (
    <div className="mk-collection-layouts-toggle" data-value={gallery ? "gallery" : "compact"}>
      <span className="mk-collection-layouts-toggle-thumb" aria-hidden />
      {MODES.map(({ mode, icon }) => (
        <span
          key={mode}
          className="mk-collection-layouts-toggle-item"
          data-target={mode === "compact" || mode === "gallery" ? `view-${mode}` : undefined}
          data-on={(gallery ? mode === "gallery" : mode === "compact") || undefined}
        >
          <HugeiconsIcon icon={icon} size={16} strokeWidth={2} />
        </span>
      ))}
    </div>
  );
}

function Toolbar({
  gallery,
  compact,
}: {
  readonly gallery: boolean;
  readonly compact: boolean;
}): ReactNode {
  return (
    <div className="mk-collection-layouts-toolbar">
      <div className="mk-collection-layouts-title">Collection</div>
      {compact ? null : (
        <>
          <span className="mk-collection-layouts-search">
            <HugeiconsIcon icon={Search01Icon} size={16} />
            <Words size={13}>Search</Words>
          </span>
          <span className="mk-collection-layouts-button">
            <HugeiconsIcon icon={FilterIcon} size={16} />
          </span>
          <span className="mk-collection-layouts-button">
            <HugeiconsIcon icon={UnsortedIcon} size={16} />
          </span>
          {/* Columns is a table control: the app drops it in Gallery */}
          <span className="mk-collection-layouts-button" data-gone={gallery || undefined}>
            <HugeiconsIcon icon={DragDropVerticalIcon} size={16} />
          </span>
        </>
      )}
      <span className="mk-collection-layouts-spacer" />
      <ViewToggle gallery={gallery} />
      {compact ? null : (
        <span className="mk-collection-layouts-add">
          <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2} />
          Add
        </span>
      )}
    </div>
  );
}

function Rows({ compact }: { readonly compact: boolean }): ReactNode {
  return (
    <div className="mk-collection-layouts-table">
      <div className="mk-collection-layouts-row mk-collection-layouts-head">
        {compact ? null : <span className="mk-collection-layouts-check" />}
        <span className="mk-collection-layouts-item-head">Item</span>
        <span className="mk-collection-layouts-end">Price</span>
        {compact ? null : (
          <>
            <span className="mk-collection-layouts-cell">Shop</span>
            <span className="mk-collection-layouts-cell">Collected</span>
            <span />
          </>
        )}
      </div>
      {FIGURES.map((figure, i) => {
        return (
          <div key={`${figure.src}-${i}`} className="mk-collection-layouts-row">
            {compact ? null : <span className="mk-collection-layouts-check" />}
            <span className="mk-collection-layouts-item">
              <span className="mk-collection-layouts-item-title">
                <Text>{figure.title}</Text>
              </span>
              <span className="mk-collection-layouts-item-sub">
                <Words>{figure.mfc}</Words>
                <span className="mk-collection-layouts-category" data-category={figure.category}>
                  {figure.category}
                </span>
              </span>
            </span>
            <span className="mk-collection-layouts-end">{figure.price}</span>
            {compact ? null : (
              <>
                <span className="mk-collection-layouts-cell">{figure.shop}</span>
                <span className="mk-collection-layouts-cell">{figure.collected}</span>
                <span className="mk-collection-layouts-more">
                  <HugeiconsIcon icon={MoreHorizontalIcon} size={16} />
                </span>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** One element per figure, laid over the table and the gallery: in Compact it
 * sits on its row's thumbnail slot, in Gallery on its tile, and it travels
 * between the two, so the figure never stops being itself. */
function Figures({ gallery, layout }: { readonly gallery: boolean; readonly layout: Layout }) {
  const g = GEOMETRY[layout];
  return (
    <div className="mk-collection-layouts-figures" aria-hidden>
      {FIGURES.map((figure, i) => {
        const box = gallery ? tileBox(g, i) : thumbBox(g, i);
        return (
          <span
            key={`${figure.src}-${i}`}
            className="mk-collection-layouts-figure"
            data-tile={gallery || undefined}
            style={
              {
                "--i": i,
                left: box.left,
                top: box.top,
                width: box.size,
                height: box.size,
              } as CSSProperties
            }
          >
            <img src={figure.src} alt="" draggable={false} data-crop={figure.crop} />
          </span>
        );
      })}
    </div>
  );
}

export function CollectionLayoutsDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<State>
      width={960}
      height={440}
      compact={{ below: 560, width: 358, height: 400 }}
      initial={initial}
      poster={poster}
      script={script}
      play="loop"
      theme={theme}
      cursor={{ at: REST }}
      className="look-myakiba mk-collection-layouts"
    >
      {(state, _rect, layout) => {
        const compact = layout === "compact";
        return (
          <div className="mk-collection-layouts-mask">
            <Window className="mk-collection-layouts-window" body={{ "data-crop": true }}>
              <div className="mk-collection-layouts-body">
                <Toolbar gallery={state.gallery} compact={compact} />
                <div
                  className="mk-collection-layouts-content"
                  data-gallery={state.gallery || undefined}
                >
                  <Rows compact={compact} />
                  <Figures gallery={state.gallery} layout={layout} />
                </div>
              </div>
            </Window>
          </div>
        );
      }}
    </Stage>
  );
}
