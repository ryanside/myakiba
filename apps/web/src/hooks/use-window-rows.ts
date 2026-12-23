import { useRouter } from "@tanstack/react-router";
import { defaultRangeExtractor, useWindowVirtualizer, windowScroll } from "@tanstack/react-virtual";
import type { Range, VirtualItem } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { RefObject } from "react";
import {
  entryKeyOf,
  isPlaceSettled,
  saveRowPlace,
  settlePlace,
  useStartingPlace,
} from "@/hooks/scroll-place";
import type { StartingPlace } from "@/hooks/scroll-place";
import type { Masonry } from "@/lib/masonry";

/** Rows mounted past each edge of the window, so a fast scroll and the Tab key find them there. */
const OVERSCAN = 8;

const SCROLL_KEYS: ReadonlySet<string> = new Set([
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  " ",
]);

/** What a list measured, kept so a page opened with Back is as tall as it was. */
export class RowHeights {
  /** The list's width, for a layout that depends on it. */
  width: number | undefined;
  /** Where a masonry gallery starts in the page. */
  top = 0;
  #layout = "";
  #byKey = new Map<string, number>();
  #masonry: { readonly heights: Map<string, number>; readonly tiles: Masonry } | undefined;

  /** Row heights by row key. Another layout, such as a density or a column count, starts empty. */
  of(layout: string): Map<string, number> {
    if (layout !== this.#layout) {
      this.#layout = layout;
      this.#byKey = new Map();
    }
    return this.#byKey;
  }

  /** Where a masonry gallery's tiles are, so Back finds each one in its place. */
  masonry(layout: string, create: (heights: Map<string, number>) => Masonry): Masonry {
    const heights = this.of(layout);
    if (this.#masonry?.heights !== heights) this.#masonry = { heights, tiles: create(heights) };
    return this.#masonry.tiles;
  }

  rememberWidth(width: number): void {
    this.width = width;
  }

  rememberTop(top: number): void {
    this.top = top;
  }
}

/**
 * Whether a key made the last scroll. Safari animates such a scroll, and moving the page then stops
 * it short of where it was going.
 */
export function useScrollsByKey(): RefObject<boolean> {
  const scrollsByKey = useRef(false);
  useEffect(() => {
    const listening = new AbortController();
    const options = { passive: true, capture: true, signal: listening.signal };
    const byKey = ({ key }: KeyboardEvent) => {
      if (SCROLL_KEYS.has(key)) scrollsByKey.current = true;
    };
    const byHand = () => {
      scrollsByKey.current = false;
    };
    window.addEventListener("keydown", byKey, options);
    for (const type of ["wheel", "touchstart", "pointerdown"]) {
      window.addEventListener(type, byHand, options);
    }
    return () => listening.abort();
  }, []);
  return scrollsByKey;
}

const heightOfElement = (element: HTMLElement): number => element.getBoundingClientRect().height;

/**
 * Mounts only the rows near the window, which is the page's one scroller. Spacers stand in for
 * the rest, so the page keeps its full height. The last row clicked or focused stays mounted
 * wherever the page scrolls, because it may hold an unsaved edit, the focus or an open popover.
 *
 * It first shows no rows, only their height as `spaceAfter`, so the window can go to its place
 * before a row is measured. A row measured while the window stands elsewhere moves the page.
 */
export function useWindowRows({
  keys,
  layout,
  heights,
  estimatedHeight,
  overscan = OVERSCAN,
  rowOf,
  heightIn = heightOfElement,
  topOf,
  isLaidOut = true,
}: {
  readonly keys: readonly string[];
  readonly layout: string;
  readonly heights: RowHeights;
  readonly estimatedHeight: number;
  readonly overscan?: number;
  /** The row that shows each item, when a row shows several. `hold` then takes an item. */
  readonly rowOf?: ReadonlyMap<string, number>;
  /** A row's height, read from the element `measure` was given. */
  readonly heightIn?: (element: HTMLElement) => number;
  /** Where the first row starts in the window. */
  readonly topOf: () => number | undefined;
  /** False until the list knows its layout. */
  readonly isLaidOut?: boolean;
}) {
  const heightByKey = heights.of(layout);
  /** Where the first row starts in the page. Unknown until the window is at its place. */
  const [listTop, setListTop] = useState<number>();
  const isPlaced = listTop !== undefined;
  const scrollMargin = listTop ?? 0;
  const router = useRouter();
  // Read before the list replaces its skeleton, which can scroll the window.
  const place = useRef<StartingPlace | "reached" | null>(null);
  /** Where the window stood when the list last put it at its place. */
  const stoodAt = useRef<number | null>(null);
  const readPlace = useStartingPlace();
  place.current ??= readPlace();
  const heldKey = useRef<string | null>(null);
  const indexByKey = useMemo(() => new Map(keys.map((key, index) => [key, index])), [keys]);

  const heightOf = (key: string | undefined): number =>
    (key === undefined ? undefined : heightByKey.get(key)) ?? estimatedHeight;
  const rangeExtractor = useCallback(
    (range: Range) => {
      const shown = defaultRangeExtractor(range);
      const held =
        heldKey.current === null ? undefined : (rowOf ?? indexByKey).get(heldKey.current);
      if (held === undefined || shown.includes(held)) return shown;
      return [...shown, held].toSorted((a, b) => a - b);
    },
    [indexByKey, rowOf],
  );
  const scrollsByKey = useScrollsByKey();

  const scrollToFn = useCallback<typeof windowScroll>(
    (offset, options, instance) => {
      const before = window.scrollY;
      if (options.adjustments === undefined) windowScroll(offset, options, instance);
      // A row above the window that turns out taller or shorter moves the page by the difference,
      // so the rows on screen stay where they are. The library would move it from where the last
      // scroll event left it, which undoes a jump made since.
      else if (!scrollsByKey.current) window.scrollBy(0, options.adjustments);
      if (stoodAt.current !== null) stoodAt.current += window.scrollY - before;
    },
    [scrollsByKey],
  );
  const measuredHeight = (element: HTMLElement): number => {
    const key = keys[Number(element.dataset["index"])];
    // An element without a layout, such as one in a hidden page, keeps the height it had.
    const height = heightIn(element) || heightOf(key);
    if (key !== undefined) heightByKey.set(key, height);
    return height;
  };
  const virtualizer = useWindowVirtualizer<HTMLElement, string>({
    // It takes its offset from the window when it starts.
    enabled: isPlaced,
    count: keys.length,
    getItemKey: useCallback((index: number) => keys[index] ?? String(index), [keys]),
    estimateSize: (index) => heightOf(keys[index]),
    measureElement: measuredHeight,
    overscan,
    scrollMargin,
    rangeExtractor,
    scrollToFn,
  });

  const measuredTop = useRef(0);
  const measureTop = useCallback(() => {
    measuredTop.current = Math.round((topOf() ?? 0) + window.scrollY);
    setListTop(measuredTop.current);
  }, [topOf]);
  const heightOfFirst = (count: number): number =>
    keys.slice(0, count).reduce((height, key) => height + heightOf(key), 0);
  const goToPlace = useEffectEvent(() => {
    if (place.current === null || place.current === "reached") return;
    const { top, inRows } = place.current;
    if (inRows?.layout === layout) {
      const { row, untilNext } = inRows;
      // The row can be shorter until it loads.
      const intoRow = Math.max(0, heightOf(keys[row]) - untilNext);
      window.scrollTo({ top: measuredTop.current + heightOfFirst(row) + intoRow });
      return;
    }
    window.scrollTo({ top });
    if (isPlaceSettled()) return;
    // The heights known now say which row that is. Rows measured above it later must not move it.
    const intoList = window.scrollY - measuredTop.current;
    let end = 0;
    const row = keys.findIndex((key) => (end += heightOf(key)) > intoList);
    if (intoList < 0 || row === -1) return;
    place.current = { top, inRows: { layout, row, untilNext: end - intoList } };
  });
  useLayoutEffect(() => {
    if (!isLaidOut || isPlaced) return;
    measureTop();
    goToPlace();
  }, [isLaidOut, isPlaced, measureTop]);
  useEffect(() => {
    if (!isPlaced) return;
    const savePlace = () => {
      const top = window.scrollY;
      // Read where the rows show. In WebKit they stand off their layout while a wheel turns.
      const row = virtualizer.getVirtualItems().find(({ end }) => end > top);
      // Above the list, a pixel is the same place.
      if (!row || top < scrollMargin) return;
      const entry = entryKeyOf(router.latestLocation);
      saveRowPlace({ entry, layout, row: row.index, untilNext: row.end - top });
    };
    window.addEventListener("pagehide", savePlace);
    return () => window.removeEventListener("pagehide", savePlace);
  }, [isPlaced, virtualizer, router, layout, scrollMargin]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measureTop);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [measureTop]);

  /** Reads every mounted row again. The library's `measureElement` skips one while the page scrolls. */
  const remeasure = useCallback(() => {
    for (const element of virtualizer.elementsCache.values()) {
      if (!element.isConnected) continue;
      const height = virtualizer.options.measureElement(element, undefined, virtualizer);
      virtualizer.resizeItem(Number(element.dataset["index"]), height);
    }
  }, [virtualizer]);
  const measuredLayout = useRef(layout);
  useLayoutEffect(() => {
    if (measuredLayout.current === layout) return;
    measuredLayout.current = layout;
    if (stoodAt.current !== null) place.current = "reached";
    virtualizer.measure();
    remeasure();
  }, [virtualizer, remeasure, layout]);

  const mounted = virtualizer.getVirtualItems();
  const showsRows = mounted.length > 0;
  // The list stays at its place while its first rows load, since a row's skeleton has another
  // height. It stops when the collector acts or anything else scrolls the window.
  useLayoutEffect(() => {
    if (!showsRows || place.current === "reached") return;
    // The router can put the window back at the old pixel after the list shows.
    const own = [stoodAt.current ?? window.scrollY, place.current?.top ?? 0];
    const isMoved = own.every((y) => Math.abs(window.scrollY - y) > 1);
    if (!isMoved && (stoodAt.current === null || !isPlaceSettled())) goToPlace();
    stoodAt.current = window.scrollY;
    if (!isMoved && !isPlaceSettled()) return;
    settlePlace();
    place.current = "reached";
  });

  /**
   * The height of the unmounted rows before `item`. Rows next to each other have none by their
   * index, since their sums can differ by a rounding error, and CSS drops a height below 0.
   */
  const spaceBefore = (item: VirtualItem, before: VirtualItem | undefined): number => {
    // In WebKit the library can hold the rows back while a wheel turns, past the top of the list.
    if (before === undefined) return Math.max(0, item.start - scrollMargin);
    return item.index === before.index + 1 ? 0 : item.start - before.end;
  };
  const rows = mounted.map((item, position) => ({
    key: String(item.key),
    index: item.index,
    /** The height of the unmounted rows between this row and the mounted one before it. */
    spaceBefore: spaceBefore(item, mounted[position - 1]),
  }));
  const last = mounted.at(-1);
  const spaceAfter = (): number => {
    if (!isPlaced) return heightOfFirst(keys.length);
    if (last?.index === keys.length - 1) return 0;
    return virtualizer.getTotalSize() + scrollMargin - (last?.end ?? scrollMargin);
  };
  return {
    rows,
    showsRows,
    spaceAfter: spaceAfter(),
    firstShown: virtualizer.range?.startIndex ?? 0,
    lastShown: virtualizer.range?.endIndex ?? 0,
    measure: virtualizer.measureElement,
    remeasure,
    hold: useCallback((key: string) => {
      heldKey.current = key;
    }, []),
  } as const;
}
