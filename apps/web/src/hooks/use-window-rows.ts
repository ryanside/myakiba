import { defaultRangeExtractor, useWindowVirtualizer, windowScroll } from "@tanstack/react-virtual";
import type { Range, VirtualItem } from "@tanstack/react-virtual";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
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
  width = 0;
  /** Where the first row starts in the page. */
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
}) {
  const heightByKey = heights.of(layout);
  const [scrollMargin, setScrollMargin] = useState(heights.top);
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
      if (options.adjustments === undefined) windowScroll(offset, options, instance);
      // A row above the window that turns out taller or shorter moves the page by the difference,
      // so the rows on screen stay where they are. The library would move it from where the last
      // scroll event left it, which undoes a jump made since.
      else if (!scrollsByKey.current) window.scrollBy(0, options.adjustments);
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
    count: keys.length,
    getItemKey: useCallback((index: number) => keys[index] ?? String(index), [keys]),
    estimateSize: (index) => heightOf(keys[index]),
    measureElement: measuredHeight,
    overscan,
    scrollMargin,
    rangeExtractor,
    scrollToFn,
  });

  const measureTop = useCallback(() => {
    const top = topOf();
    if (top === undefined) return;
    heights.rememberTop(Math.round(top + window.scrollY));
    setScrollMargin(heights.top);
  }, [topOf, heights]);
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
    virtualizer.measure();
    remeasure();
  }, [virtualizer, remeasure, layout]);

  const mounted = virtualizer.getVirtualItems();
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
  const isEndMounted = last?.index === keys.length - 1;
  return {
    rows,
    spaceAfter: isEndMounted
      ? 0
      : virtualizer.getTotalSize() + scrollMargin - (last?.end ?? scrollMargin),
    firstShown: virtualizer.range?.startIndex ?? 0,
    lastShown: virtualizer.range?.endIndex ?? 0,
    measure: virtualizer.measureElement,
    remeasure,
    hold: useCallback((key: string) => {
      heldKey.current = key;
    }, []),
  } as const;
}
