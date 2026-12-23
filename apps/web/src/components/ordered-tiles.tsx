import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useDropRow } from "@/components/arranged-rows";
import { RowLoadFailed } from "@/components/data-table/row-load-failed";
import { DropIndicator } from "@/components/media-tile";
import type { DropGeometry, DropLines } from "@/components/media-tile";
import { NO_IDS, useReadAhead, useRow } from "@/data/ordered-list";
import type { WritableFamily } from "@/data/catalog";
import type { RowRead, ShowRow } from "@/data/ordered-list";
import { useMasonryTiles } from "@/hooks/use-masonry-tiles";
import { useWindowRows } from "@/hooks/use-window-rows";
import type { RowHeights } from "@/hooks/use-window-rows";
import { Masonry } from "@/lib/masonry";
import { cn } from "@/lib/utils";

type TilesProps<F extends WritableFamily, Row> = {
  /** Every tile's id, in order. */
  readonly ids: readonly string[];
  readonly read: RowRead<F, Row>;
  readonly showRow?: ShowRow<Row>;
  readonly heights: RowHeights;
  readonly tileWidth: number;
  /** Pixels between tiles. */
  readonly gap: { readonly x: number; readonly y: number };
  readonly estimateTileHeight: (width: number) => number;
  /** `animated` is off for a tile that mounts because the page scrolled to it. */
  readonly renderTile: (row: Row, animated: boolean) => ReactNode;
  /** Where a drop's line sits in the gap. */
  readonly dropLines: DropLines;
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

/** The column count, and the width each tile gets. */
function useColumns(
  gridRef: RefObject<HTMLDivElement | null>,
  {
    heights,
    tileWidth,
    gap,
  }: Pick<TilesProps<WritableFamily, unknown>, "heights" | "tileWidth" | "gap">,
) {
  const laidOutWidth = useWidth(gridRef, heights);
  const width = laidOutWidth || tileWidth;
  const columns = Math.max(1, Math.floor((width + gap.x) / (tileWidth + gap.x)));
  return {
    isLaidOut: laidOutWidth !== undefined,
    width,
    columns,
    shownWidth: (width - gap.x * (columns - 1)) / columns,
  };
}

/** False while the first tiles paint. Only those arrive with motion. */
function usePainted(showsTiles: boolean): RefObject<boolean> {
  const painted = useRef(false);
  useEffect(() => {
    painted.current = showsTiles;
  }, [showsTiles]);
  return painted;
}

/**
 * Tiles in equal lines, of a list that loads as you scroll. It mounts the lines near the window. The tiles share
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
  estimateTileHeight,
  renderTile,
  dropLines,
  skeleton,
  failure,
}: TilesProps<F, Row>): React.JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null);
  const { isLaidOut, width, columns, shownWidth } = useColumns(gridRef, {
    heights,
    tileWidth,
    gap,
  });
  const lines = useMemo(
    () => Array.from({ length: Math.ceil(ids.length / columns) }, (_, line) => String(line)),
    [ids.length, columns],
  );
  const lineOf = useMemo(
    () => new Map(ids.map((id, index) => [id, Math.floor(index / columns)])),
    [ids, columns],
  );
  const { rows, showsRows, spaceAfter, firstShown, lastShown, measure, remeasure, hold } =
    useWindowRows({
      keys: lines,
      layout: `lines:${columns}:${tileWidth}:${width}`,
      heights,
      estimatedHeight: estimateTileHeight(shownWidth) + gap.y,
      overscan: 2,
      rowOf: lineOf,
      heightIn: heightOfLine,
      topOf: useCallback(() => gridRef.current?.getBoundingClientRect().top, []),
      isLaidOut,
    });
  const painted = usePainted(showsRows);
  useReadAhead(read, showsRows ? ids : NO_IDS, firstShown * columns, (lastShown + 1) * columns - 1);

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
      className="grid"
      style={{
        columnGap: gap.x,
        paddingTop: rows[0]?.spaceBefore ?? spaceAfter,
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
      }}
    >
      {rows.flatMap(({ key: line, index }, position) => [
        ...ids.slice(index * columns, (index + 1) * columns).map((id) => (
          <TileFrame
            key={id}
            id={id}
            dropLine={columns === 1 ? dropLines.stacked : dropLines.beside}
            hold={hold}
          >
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
          className="col-span-full"
          style={{
            height: rows[position + 1]?.spaceBefore ?? spaceAfter,
            marginTop: gap.y,
          }}
        />,
      ])}
    </div>
  );
}

/** A tile's box, which takes the drop of another. A drag renders it alone, not the tile. */
function TileFrame({
  id,
  dropLine,
  hold,
  children,
}: {
  readonly id: string;
  readonly dropLine: DropGeometry;
  readonly hold: (id: string) => void;
  readonly children: ReactNode;
}): React.JSX.Element {
  const { setNodeRef, dropPlacement, isDragged } = useDropRow(id);
  return (
    <div
      ref={setNodeRef}
      data-slot="tile"
      data-tile={id}
      className={cn("relative min-w-0", isDragged && "opacity-50")}
      onFocus={() => hold(id)}
      onPointerDownCapture={() => hold(id)}
    >
      <DropIndicator placement={dropPlacement} geometry={dropLine} />
      {children}
    </div>
  );
}

/**
 * Tiles of any height that fill columns, of a list that loads as you scroll. It mounts the tiles
 * near the window, each at a place of its own, in the list's order.
 */
export function MasonryTiles<F extends WritableFamily, Row>({
  ids,
  read,
  showRow,
  heights,
  tileWidth,
  gap,
  estimateTileHeight,
  renderTile,
  skeleton,
  failure,
}: Omit<TilesProps<F, Row>, "dropLines">): React.JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null);
  const { isLaidOut, width, columns, shownWidth } = useColumns(gridRef, {
    heights,
    tileWidth,
    gap,
  });
  const estimate = estimateTileHeight(shownWidth);
  const layout = `masonry:${columns}:${tileWidth}:${width}`;
  const masonry = heights.masonry(
    layout,
    (byId) => new Masonry({ columns, gap: gap.y, estimate, heights: byId }),
  );
  const { tiles, showsTiles, height, first, last, hold } = useMasonryTiles({
    gridRef,
    ids,
    masonry,
    layout,
    isLaidOut,
  });
  const painted = usePainted(showsTiles);
  useReadAhead(read, showsTiles ? ids : NO_IDS, first, last);

  const placeholder = useMemo(
    () => <div style={{ height: estimate }}>{skeleton}</div>,
    [estimate, skeleton],
  );
  return (
    <div style={{ height }}>
      {/* It has no height of its own, so watching its width tells nothing when a tile is placed. */}
      <div ref={gridRef} className="relative">
        {tiles.map(({ id, index, column, top }) => (
          <div
            key={id}
            data-slot="tile"
            data-tile={id}
            data-index={index}
            className="absolute"
            style={{ top, left: column * (shownWidth + gap.x), width: shownWidth }}
            onFocus={() => hold(id)}
            onPointerDownCapture={() => hold(id)}
          >
            <OrderedTile
              id={id}
              read={read}
              showRow={showRow}
              renderTile={renderTile}
              skeleton={placeholder}
              failure={failure}
              painted={painted}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The grid's width. The one last seen is kept, so a page opened with Back lays out at once. */
function useWidth(
  gridRef: RefObject<HTMLDivElement | null>,
  heights: RowHeights,
): number | undefined {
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
  TilesProps<F, Row>,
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
