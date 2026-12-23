import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { useScrollsByKey } from "@/hooks/use-window-rows";
import type { RowHeights } from "@/hooks/use-window-rows";
import type { Masonry, PlacedTile } from "@/lib/masonry";

/** Pixels past each edge of the window where tiles mount, so their pictures come in time. */
const MARGIN = 800;

type ShownTiles = {
  readonly tiles: readonly PlacedTile[];
  readonly height: number;
  /** The first and last tile on screen, by their place in the list. */
  readonly first: number;
  readonly last: number;
};

function shownBy(masonry: Masonry, held: string | null): ShownTiles {
  const onScreen = masonry.tilesWithin(0);
  return {
    tiles: masonry.tilesWithin(MARGIN, held),
    height: masonry.height,
    first: onScreen[0]?.index ?? 0,
    last: onScreen.at(-1)?.index ?? 0,
  };
}

const isSame = (shown: ShownTiles, other: ShownTiles): boolean =>
  shown.height === other.height &&
  shown.first === other.first &&
  shown.last === other.last &&
  shown.tiles.length === other.tiles.length &&
  shown.tiles.every((tile, at) => {
    const { id, index, column, top } = other.tiles[at] ?? {};
    return tile.id === id && tile.index === index && tile.column === column && tile.top === top;
  });

/**
 * Mounts only the masonry tiles near the window, which is the page's one scroller, and places each
 * one. The last tile clicked or focused stays mounted wherever the page scrolls, because it may
 * hold the focus or an open sheet. Each tile's element carries its id in `data-tile`.
 */
export function useMasonryTiles({
  gridRef,
  ids,
  masonry,
  heights,
}: {
  readonly gridRef: RefObject<HTMLDivElement | null>;
  readonly ids: readonly string[];
  readonly masonry: Masonry;
  readonly heights: RowHeights;
}) {
  const held = useRef<string | null>(null);
  const scrollsByKey = useScrollsByKey();
  // The router scrolls a page opened with Back only after its first layout. Until then the window
  // is where it was when the page closed.
  const waitsForScroll = useRef(masonry.isPlaced);
  const [shown, setShown] = useState(() => {
    masonry.setIds(ids);
    if (!masonry.isPlaced) {
      const top = window.scrollY - heights.top;
      masonry.lookAt({ top, bottom: top + window.innerHeight });
      masonry.place(MARGIN);
    }
    return shownBy(masonry, null);
  });

  /** Takes the heights of tiles, and shows the tiles that belong near the window now. */
  const show = useCallback(
    (measured: Iterable<HTMLElement>) => {
      const grid = gridRef.current;
      if (!grid) return;
      const heightById = new Map<string, number>();
      for (const element of measured) {
        const { height } = element.getBoundingClientRect();
        const id = element.dataset["tile"];
        // A tile in a hidden page has no height.
        if (id !== undefined && height > 0) heightById.set(id, height);
      }
      masonry.setIds(ids);
      if (!waitsForScroll.current) {
        const top = -grid.getBoundingClientRect().top;
        masonry.lookAt({ top, bottom: top + window.innerHeight });
      }
      masonry.measure(heightById);
      masonry.place(MARGIN);
      const next = shownBy(masonry, held.current);
      setShown((now) => (isSame(now, next) ? now : next));
    },
    [gridRef, masonry, ids],
  );

  const sizes = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    const showNow = (measured: Iterable<HTMLElement>) => {
      flushSync(() => show(measured));
    };
    const observer = new ResizeObserver((entries) => {
      showNow(
        entries.map(({ target }) => target).filter((target) => target instanceof HTMLElement),
      );
    });
    // The page above the tiles can change its height too.
    observer.observe(document.body);
    for (const element of gridRef.current?.children ?? []) observer.observe(element);
    sizes.current = observer;
    const listening = new AbortController();
    const options = { passive: true, signal: listening.signal };
    const onMove = () => {
      waitsForScroll.current = false;
      showNow([]);
    };
    window.addEventListener("scroll", onMove, options);
    window.addEventListener("resize", onMove, options);
    return () => {
      listening.abort();
      observer.disconnect();
    };
  }, [gridRef, show]);
  useEffect(() => {
    // Not in the effect itself: a tile measured in the first layout runs it before the router scrolls.
    const frame = requestAnimationFrame(() => {
      waitsForScroll.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const measuredElements = useRef(new Map<string, Element>());
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const shift = masonry.takeShift();
    if (shift !== 0 && !scrollsByKey.current) window.scrollBy(0, shift);
    heights.rememberTop(grid.getBoundingClientRect().top + window.scrollY);

    const before = measuredElements.current;
    // The tiles' elements stand in the grid in the same order.
    const mounted = new Map(
      shown.tiles.flatMap(({ id }, at) => {
        const element = grid.children[at];
        return element instanceof HTMLElement ? [[id, element] as const] : [];
      }),
    );
    measuredElements.current = mounted;
    const fresh = [...mounted].flatMap(([id, element]) =>
      before.get(id) === element ? [] : [element],
    );
    for (const element of before.values()) {
      if (!element.isConnected) sizes.current?.unobserve(element);
    }
    // A tile first observed while sizes are delivered would make the browser report an error.
    requestAnimationFrame(() => {
      for (const element of fresh) if (element.isConnected) sizes.current?.observe(element);
    });
    show(fresh);
  }, [gridRef, masonry, heights, scrollsByKey, show, shown.tiles]);

  return {
    ...shown,
    hold: useCallback((id: string) => {
      held.current = id;
    }, []),
  } as const;
}
