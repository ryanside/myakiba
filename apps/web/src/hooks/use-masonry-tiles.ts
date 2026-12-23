import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { useListPlace, useSavedPlace } from "@/hooks/scroll-place";
import { useScrollsByKey } from "@/hooks/use-window-rows";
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
 *
 * It first shows no tiles, only their height, so the window can go to its place before a tile is
 * measured. The tiles are then placed outward from the one that was at the window's top.
 */
export function useMasonryTiles({
  gridRef,
  ids,
  masonry,
  layout,
  isLaidOut,
}: {
  readonly gridRef: RefObject<HTMLDivElement | null>;
  readonly ids: readonly string[];
  readonly masonry: Masonry;
  readonly layout: string;
  /** False until the gallery knows its layout. */
  readonly isLaidOut: boolean;
}) {
  const held = useRef<string | null>(null);
  const scrollsByKey = useScrollsByKey();
  const placeRef = useListPlace();
  /** Unknown until the window is at its place. */
  const [shown, setShown] = useState<ShownTiles>();
  const showsTiles = shown !== undefined;
  if (!showsTiles) masonry.setIds(ids);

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
      const top = -grid.getBoundingClientRect().top;
      masonry.lookAt({ top, bottom: top + window.innerHeight });
      masonry.measure(heightById);
      masonry.place(MARGIN);
      const next = shownBy(masonry, held.current);
      setShown((now) => (now && isSame(now, next) ? now : next));
    },
    [gridRef, masonry, ids],
  );

  const topOfWindow = () => -(gridRef.current?.getBoundingClientRect().top ?? 0);
  const tileAtTop = () => {
    const top = topOfWindow();
    const row = showsTiles && top >= 0 ? masonry.tileAt(top) : undefined;
    if (row === undefined) return;
    return { row, untilNext: masonry.endOf(row) - top };
  };
  useSavedPlace(layout, tileAtTop);
  /** The layout whose tiles were last placed outward from the window's place. */
  const startedLayout = useRef<string | null>(null);
  const goToPlace = useEffectEvent(() => {
    const target = placeRef.current?.target;
    if (!target) return;
    const { top, inRows } = target;
    const listTop = window.scrollY - topOfWindow();
    const start = inRows?.layout === layout ? inRows : undefined;
    // A list that got shorter ends before the tile, so the window goes to its end.
    const isInList = start !== undefined && start.row < ids.length;
    const isFirstTime = startedLayout.current !== layout;
    startedLayout.current = layout;
    if (isFirstTime) {
      window.scrollTo({ top });
      if (isInList) masonry.startAt(start.row, Math.max(0, topOfWindow()) + start.untilNext);
    }
    if (isInList) window.scrollTo({ top: listTop + masonry.endOf(start.row) - start.untilNext });
    else if (showsTiles) window.scrollTo({ top });
    if (isFirstTime && showsTiles) show([]);
    if (start || !showsTiles) return;
    // The places known now say which tile that is. Tiles measured later must not move it.
    const atTop = tileAtTop();
    if (atTop) placeRef.current?.setRow({ layout, ...atTop });
  });
  useLayoutEffect(() => {
    if (!isLaidOut || showsTiles) return;
    goToPlace();
    show([]);
  }, [isLaidOut, showsTiles, show]);

  const sizes = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    if (!showsTiles) return;
    const showNow = (measured: Iterable<HTMLElement>) => {
      flushSync(() => show(measured));
    };
    const observer = new ResizeObserver((entries) => {
      showNow(
        entries.map(({ target }) => target).filter((target) => target instanceof HTMLElement),
      );
    });
    for (const element of gridRef.current?.children ?? []) observer.observe(element);
    sizes.current = observer;
    const listening = new AbortController();
    const options = { passive: true, signal: listening.signal };
    const onMove = () => showNow([]);
    window.addEventListener("scroll", onMove, options);
    window.addEventListener("resize", onMove, options);
    return () => {
      listening.abort();
      observer.disconnect();
    };
  }, [gridRef, show, showsTiles]);

  const shownLayout = useRef(layout);
  useLayoutEffect(() => {
    if (shownLayout.current === layout) return;
    shownLayout.current = layout;
    placeRef.current?.startAgain();
  }, [layout, placeRef]);

  const tiles = shown?.tiles;
  const measuredElements = useRef(new Map<string, Element>());
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || !tiles) return;
    const shift = masonry.takeShift();
    if (shift !== 0 && !scrollsByKey.current) {
      const from = window.scrollY;
      window.scrollBy(0, shift);
      placeRef.current?.scrolledBy(window.scrollY - from);
    }

    const before = measuredElements.current;
    // The tiles' elements stand in the grid in the same order.
    const mounted = new Map(
      tiles.flatMap(({ id }, at) => {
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
  }, [gridRef, masonry, scrollsByKey, placeRef, show, tiles]);

  useLayoutEffect(() => {
    if (showsTiles) placeRef.current?.hold(() => goToPlace());
  });

  return {
    ...(shown ?? { tiles: [], height: masonry.height, first: 0, last: 0 }),
    showsTiles,
    hold: useCallback((id: string) => {
      held.current = id;
    }, []),
  } as const;
}
