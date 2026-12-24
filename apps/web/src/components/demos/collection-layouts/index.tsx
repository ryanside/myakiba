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
import "./collection-layouts.css";

// Collection, the view toggle: Compact to Gallery and back. Each figure keeps
// its identity across the switch: its row thumbnail grows into its gallery
// tile on a short stagger while the rows' words fade, and on the way back
// every tile flies home to its own row. Nothing cross-fades between two
// layouts: there is one image per figure the whole time.
//
// The Item cell is ItemTitleCell: the title over the category, without the
// MFC number.

type State = { gallery: boolean };

const initial: State = { gallery: false };
const poster: State = { gallery: true };

interface Figure {
  readonly src: string;
  /** Where a square crop sits on a tall photo: the top, or lower down */
  readonly crop?: "low";
  readonly title: string;
  readonly category: "Prepainted" | "Plushes" | "Books" | "Accessories";
  readonly price: string;
  readonly shop: string;
  readonly collected: string;
}

const figure = (
  n: number,
  title: string,
  category: Figure["category"],
  price: string,
  shop: string,
  collected: string,
): Figure => ({ src: `/example-item${n}.webp`, title, category, price, shop, collected });

// The same figures carry the same names across the page's demos. The last
// is a second listing of the first figure, its photo cropped lower, far from
// it in the gallery's corner.
const FIGURES: readonly Figure[] = [
  figure(5, "Akari Labcoat 1/7 Scale", "Prepainted", "$249.00", "Lantern Figures", "09/06/2026"),
  figure(2, "Sora 1/4 Scale", "Prepainted", "$289.00", "Kumo Hobby", "06/11/2026"),
  figure(6, "Hoshino Aria 1/7 Scale", "Prepainted", "$189.00", "Lantern Figures", "09/06/2026"),
  figure(3, "Momo Plush", "Plushes", "$34.50", "Kumo Hobby", "06/11/2026"),
  figure(4, "Hanami 1/7 Scale", "Prepainted", "$162.70", "Kumo Hobby", "06/11/2026"),
  figure(7, "Kaze Fairy 1/7 Scale", "Prepainted", "$142.80", "Lantern Figures", "08/02/2026"),
  figure(1, "Art Works 2004-2010", "Books", "$28.20", "Tsuki Books", "10/21/2025"),
  {
    ...figure(5, "Akari Acrylic Stand", "Accessories", "$16.40", "Tsuki Books", "10/21/2025"),
    crop: "low",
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
            Search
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
      {FIGURES.map((item) => (
        <div key={item.title} className="mk-collection-layouts-row">
          {compact ? null : <span className="mk-collection-layouts-check" />}
          <span className="mk-collection-layouts-item">
            <span className="mk-collection-layouts-item-title">
              <Text>{item.title}</Text>
            </span>
            <span className="mk-collection-layouts-item-sub" data-category={item.category}>
              {item.category}
            </span>
          </span>
          <span className="mk-collection-layouts-end">{item.price}</span>
          {compact ? null : (
            <>
              <span className="mk-collection-layouts-cell">{item.shop}</span>
              <span className="mk-collection-layouts-cell">{item.collected}</span>
              <span className="mk-collection-layouts-more">
                <HugeiconsIcon icon={MoreHorizontalIcon} size={16} />
              </span>
            </>
          )}
        </div>
      ))}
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
      {FIGURES.map(({ src, crop, title }, i) => {
        const box = gallery ? tileBox(g, i) : thumbBox(g, i);
        return (
          <span
            key={title}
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
            <img src={src} alt="" draggable={false} data-crop={crop} />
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
