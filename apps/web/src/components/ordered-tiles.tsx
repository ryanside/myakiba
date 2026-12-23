import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useDropRow } from "@/components/arranged-rows";
import { RowLoadFailed } from "@/components/data-table/row-load-failed";
import { DropIndicator } from "@/components/media-tile";
import type { DropGeometry } from "@/components/media-tile";
import { useReadAhead, useRow } from "@/data/ordered-list";
import type { WritableFamily } from "@/data/catalog";
import type { RowRead, ShowRow } from "@/data/ordered-list";
import { useWindowRows } from "@/hooks/use-window-rows";
import type { RowHeights } from "@/hooks/use-window-rows";
import { cn } from "@/lib/utils";

/** Tiles per column in one masonry block. CSS balances each block, so no tile moves later. A taller block mounts too many tiles in one frame. */
const MASONRY_COLUMN = 3;

type OrderedTilesProps<F extends WritableFamily, Row> = {
  /** Every tile's id, in order. */
  readonly ids: readonly string[];
  readonly read: RowRead<F, Row>;
  readonly showRow?: ShowRow<Row>;
  readonly heights: RowHeights;
  readonly tileWidth: number;
  /** Pixels between tiles. */
  readonly gap: { readonly x: number; readonly y: number };
  /** `lines` puts tiles in equal rows, and `masonry` fills columns with tiles of any height. */
  readonly arrangement: "lines" | "masonry";
  readonly estimateTileHeight: (width: number) => number;
  /** `animated` is off for a tile that mounts because the page scrolled to it. */
  readonly renderTile: (row: Row, animated: boolean) => ReactNode;
  /** Where a drop's line sits in the gap. Tiles without one, such as masonry's, take no drop. */
  readonly dropLine?: DropGeometry;
  readonly skeleton: ReactNode;
  readonly failure: string;
};

/** A line's height: from the rule above it, or the top of the tiles, down to its own rule. */
function heightOfLine(rule: HTMLElement): number {
  let above = rule.previousElementSibling;
  while (above && !above.matches("[data-index]")) above = above.previousElementSibling;
  const tiles = rule.parentElement;
  const top =
    above?.getBoundingClientRect().bottom ??
    (tiles ? tiles.getBoundingClientRect().top + Number.parseFloat(tiles.style.paddingTop) : 0);
  return rule.getBoundingClientRect().top - top;
}

/**
 * Tiles of a list that loads as you scroll. It mounts the lines near the window. The tiles share
 * one parent, with an empty rule across it below each line, so a tile that an edit moves to
 * another line keeps its element, with the focus and any open sheet.
 */
export function OrderedTiles<F extends WritableFamily, Row>({
  ids,
  read,
  showRow,
  heights,
  tileWidth,
  gap,
  arrangement,
  estimateTileHeight,
  renderTile,
  dropLine,
  skeleton,
  failure,
}: OrderedTilesProps<F, Row>): React.JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null);
  const width = useWidth(gridRef, heights);
  const columns = Math.max(1, Math.floor((width + gap.x) / (tileWidth + gap.x)));
  const shownWidth = (width - gap.x * (columns - 1)) / columns;
  const perLine = arrangement === "masonry" ? columns * MASONRY_COLUMN : columns;
  const lines = useMemo(
    () => Array.from({ length: Math.ceil(ids.length / perLine) }, (_, line) => String(line)),
    [ids.length, perLine],
  );
  const lineOf = useMemo(
    () => new Map(ids.map((id, index) => [id, Math.floor(index / perLine)])),
    [ids, perLine],
  );
  const { rows, spaceAfter, firstShown, lastShown, measure, remeasure, hold } = useWindowRows({
    keys: lines,
    layout: `${arrangement}:${columns}:${tileWidth}:${width}`,
    heights,
    estimatedHeight:
      (arrangement === "masonry" ? MASONRY_COLUMN : 1) * (estimateTileHeight(shownWidth) + gap.y),
    overscan: arrangement === "masonry" ? 1 : 2,
    rowOf: lineOf,
    heightIn: heightOfLine,
    topOf: useCallback(() => gridRef.current?.getBoundingClientRect().top, []),
  });
  const painted = useRef(false);
  useEffect(() => {
    painted.current = true;
  }, []);
  useReadAhead(read, ids, firstShown * perLine, (lastShown + 1) * perLine - 1);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(remeasure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [remeasure]);

  return (
    <div
      ref={gridRef}
      className={cn("[overflow-anchor:none]", arrangement === "lines" && "grid")}
      style={{
        columnGap: gap.x,
        paddingTop: rows[0]?.spaceBefore ?? 0,
        ...(arrangement === "lines"
          ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
          : { columnWidth: tileWidth }),
      }}
    >
      {rows.flatMap(({ key: line, index }, position) => [
        ...ids.slice(index * perLine, (index + 1) * perLine).map((id) => (
          <TileFrame key={id} id={id} dropLine={dropLine} hold={hold}>
            <OrderedTile
              id={id}
              read={read}
              showRow={showRow}
              renderTile={renderTile}
              skeleton={skeleton}
              failure={failure}
              painted={painted}
            />
          </TileFrame>
        )),
        <div
          key={`below ${line}`}
          ref={measure}
          data-index={index}
          aria-hidden="true"
          className={arrangement === "lines" ? "col-span-full" : "[column-span:all]"}
          style={{
            height: rows[position + 1]?.spaceBefore ?? spaceAfter,
            // A masonry tile brings its own gap.
            marginTop: arrangement === "lines" ? gap.y : 0,
          }}
        />,
      ])}
    </div>
  );
}

function TileFrame({
  id,
  dropLine,
  hold,
  children,
}: {
  readonly id: string;
  readonly dropLine: DropGeometry | undefined;
  readonly hold: (id: string) => void;
  readonly children: ReactNode;
}): React.JSX.Element {
  const { setNodeRef, dropPlacement, isDragged } = useDropRow(id);
  return (
    <div
      ref={dropLine && setNodeRef}
      data-tile={id}
      className={cn(dropLine ? "relative min-w-0" : "contents", isDragged && "opacity-50")}
      onFocus={() => hold(id)}
      onPointerDownCapture={() => hold(id)}
    >
      {dropLine ? <DropIndicator placement={dropPlacement} geometry={dropLine} /> : null}
      {children}
    </div>
  );
}

/** The grid's width. The one last seen is kept, so a page opened with Back lays out at once. */
function useWidth(gridRef: RefObject<HTMLDivElement | null>, heights: RowHeights): number {
  const [width, setWidth] = useState(heights.width);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measureWidth = () => {
      heights.rememberWidth(grid.clientWidth);
      setWidth(grid.clientWidth);
    };
    measureWidth();
    const observer = new ResizeObserver(measureWidth);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [gridRef, heights]);
  return width;
}

type OrderedTileProps<F extends WritableFamily, Row> = Pick<
  OrderedTilesProps<F, Row>,
  "read" | "showRow" | "renderTile" | "skeleton" | "failure"
> & { readonly id: string; readonly painted: RefObject<boolean> };

function Tile<F extends WritableFamily, Row>({
  id,
  read,
  showRow,
  renderTile,
  skeleton,
  failure,
  painted,
}: OrderedTileProps<F, Row>): ReactNode {
  const { row, failed, retry } = useRow(read, id, showRow);
  // Only the tiles of the first paint arrive with motion.
  const animated = useMemo(() => !painted.current, [painted]);
  if (row !== undefined) return renderTile(row, animated);
  return failed ? <RowLoadFailed message={failure} onRetry={retry} /> : skeleton;
}

const OrderedTile = memo(Tile) as typeof Tile;
