import { defaultRangeExtractor, useWindowVirtualizer } from "@tanstack/react-virtual";
import type { Range } from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

/** Rows mounted past each edge of the window, so a fast scroll and the Tab key find them there. */
const OVERSCAN = 8;

/** What a list measured, kept so a page opened with Back is as tall as it was. */
export class RowHeights {
  /** The list's width, for a layout that depends on it. */
  width = 0;
  #layout = "";
  #byKey = new Map<string, number>();

  /** Row heights by row key. Another layout, such as a density or a column count, starts empty. */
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
  topOf,
}: {
  readonly keys: readonly string[];
  readonly layout: string;
  readonly heights: RowHeights;
  readonly estimatedHeight: number;
  readonly overscan?: number;
  /** Where the first row starts in the window. */
  readonly topOf: () => number | undefined;
}) {
  const heightByKey = heights.of(layout);
  const [scrollMargin, setScrollMargin] = useState(0);
  const heldKey = useRef<string | null>(null);
  const indexByKey = useMemo(() => new Map(keys.map((key, index) => [key, index])), [keys]);

  const heightOf = (key: string | undefined): number =>
    (key === undefined ? undefined : heightByKey.get(key)) ?? estimatedHeight;
  const rangeExtractor = useCallback(
    (range: Range) => {
      const shown = defaultRangeExtractor(range);
      const held = heldKey.current === null ? undefined : indexByKey.get(heldKey.current);
      if (held === undefined || shown.includes(held)) return shown;
      return [...shown, held].toSorted((a, b) => a - b);
    },
    [indexByKey],
  );
  const virtualizer = useWindowVirtualizer<HTMLElement, string>({
    count: keys.length,
    getItemKey: useCallback((index: number) => keys[index] ?? String(index), [keys]),
    estimateSize: (index) => heightOf(keys[index]),
    measureElement: (element) => {
      const key = keys[Number(element.dataset["index"])];
      // An element without a layout, such as one in a hidden page, keeps the height it had.
      const height = element.getBoundingClientRect().height || heightOf(key);
      if (key !== undefined) heightByKey.set(key, height);
      return height;
    },
    overscan,
    scrollMargin,
    rangeExtractor,
  });

  const measureTop = useCallback(() => {
    const top = topOf();
    if (top !== undefined) setScrollMargin(Math.round(top + window.scrollY));
  }, [topOf]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measureTop);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [measureTop]);

  const measuredLayout = useRef(layout);
  useLayoutEffect(() => {
    if (measuredLayout.current === layout) return;
    measuredLayout.current = layout;
    virtualizer.measure();
    for (const element of virtualizer.elementsCache.values()) virtualizer.measureElement(element);
  }, [virtualizer, layout]);

  const mounted = virtualizer.getVirtualItems();
  const rows = mounted.map((item, position) => ({
    key: String(item.key),
    index: item.index,
    /** The height of the unmounted rows between this row and the mounted one before it. */
    spaceBefore: item.start - (mounted[position - 1]?.end ?? scrollMargin),
  }));
  const end = mounted.at(-1)?.end ?? scrollMargin;
  return {
    rows,
    spaceAfter: virtualizer.getTotalSize() + scrollMargin - end,
    firstShown: virtualizer.range?.startIndex ?? 0,
    lastShown: virtualizer.range?.endIndex ?? 0,
    measure: virtualizer.measureElement,
    hold: useCallback((key: string) => {
      heldKey.current = key;
    }, []),
  } as const;
}
