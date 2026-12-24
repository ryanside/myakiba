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
import {
  endRestore,
  entryKeyOf,
  hasRestoreEnded,
  saveRowPlace,
  useStartingPlace,
} from "@/hooks/scroll-place";
import type { StartingPlace } from "@/hooks/scroll-place";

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

export class RowHeights {
  width: number | undefined;
  #layout = "";
  #byKey = new Map<string, number>();

  of(layout: string): Map<string, number> {
    if (layout !== this.#layout) {
      this.#layout = layout;
      this.#byKey = new Map();
    }
    return this.#byKey;
  }

  rememberWidth(width: number): void {
    this.width = width;
  }
}

const heightOfElement = (element: HTMLElement): number => element.getBoundingClientRect().height;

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
  readonly rowOf?: ReadonlyMap<string, number>;
  readonly heightIn?: (element: HTMLElement) => number;
  readonly topOf: () => number | undefined;
  readonly isLaidOut?: boolean;
}) {
  const heightByKey = heights.of(layout);
  const [listTop, setListTop] = useState<number>();
  const isPlaced = listTop !== undefined;
  const scrollMargin = listTop ?? 0;
  const router = useRouter();
  const place = useRef<StartingPlace | "reached" | null>(null);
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

  const scrollToFn = useCallback<typeof windowScroll>((offset, options, instance) => {
    const before = window.scrollY;
    if (options.adjustments === undefined) windowScroll(offset, options, instance);
    // A row above the window that turns out taller or shorter moves the page by the difference,
    // so the rows on screen stay where they are. The library would move it from where the last
    // scroll event left it, which undoes a jump made since. Safari animates a scroll made with
    // a key, and moving the page then stops it short of where it was going.
    else if (!scrollsByKey.current) window.scrollBy(0, options.adjustments);
    if (stoodAt.current !== null) stoodAt.current += window.scrollY - before;
  }, []);
  const measuredHeight = (element: HTMLElement): number => {
    const key = keys[Number(element.dataset["index"])];
    const height = heightIn(element) || heightOf(key);
    if (key !== undefined) heightByKey.set(key, height);
    return height;
  };
  // The list keeps its rows in place itself. The browser's own scroll anchoring would move them
  // again, also before the stylesheet applies, and would follow a focused row that an edit moves.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("overflow-anchor", "none");
    return () => {
      style.removeProperty("overflow-anchor");
    };
  }, []);
  const virtualizer = useWindowVirtualizer<HTMLElement, string>({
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
  const rowAtOffset = (offset: number) => {
    if (offset < 0) return;
    let end = 0;
    const row = keys.findIndex((key) => (end += heightOf(key)) > offset);
    return row === -1 ? undefined : { row, pixelsToRowEnd: end - offset };
  };
  const goToPlace = useEffectEvent(() => {
    if (place.current === null || place.current === "reached") return;
    const { top, inRows } = place.current;
    if (inRows?.layout === layout) {
      const { row, pixelsToRowEnd } = inRows;
      const intoRow = Math.max(0, heightOf(keys[row]) - pixelsToRowEnd);
      window.scrollTo({ top: measuredTop.current + heightOfFirst(row) + intoRow });
      return;
    }
    window.scrollTo({ top });
    if (hasRestoreEnded()) return;
    const atTop = rowAtOffset(window.scrollY - measuredTop.current);
    if (atTop) place.current = { top, inRows: { layout, ...atTop } };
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
      if (!row || top < scrollMargin) return;
      const entry = entryKeyOf(router.latestLocation);
      saveRowPlace({ entry, layout, row: row.index, pixelsToRowEnd: row.end - top });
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
  useLayoutEffect(() => {
    if (!showsRows || place.current === "reached") return;
    const own = [stoodAt.current ?? window.scrollY, place.current?.top ?? 0];
    const isMoved = own.every((y) => Math.abs(window.scrollY - y) > 1);
    if (!isMoved && (stoodAt.current === null || !hasRestoreEnded())) goToPlace();
    stoodAt.current = window.scrollY;
    if (!isMoved && !hasRestoreEnded()) return;
    endRestore();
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
