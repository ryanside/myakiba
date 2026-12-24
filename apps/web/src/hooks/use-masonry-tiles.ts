import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { useListPlace, useSavedPlace } from "@/hooks/scroll-place";
import { useScrollsByKey } from "@/hooks/use-window-rows";
import type { Masonry, PlacedTile } from "@/lib/masonry";

const MARGIN = 800;

type ShownTiles = {
  readonly tiles: readonly PlacedTile[];
  readonly height: number;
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
  readonly isLaidOut: boolean;
}) {
  const held = useRef<string | null>(null);
  const scrollsByKey = useScrollsByKey();
  const placeRef = useListPlace();
  const [shown, setShown] = useState<ShownTiles>();
  const showsTiles = shown !== undefined;
  if (!showsTiles) masonry.setIds(ids);

  const show = useCallback(
    (measured: Iterable<HTMLElement>) => {
      const grid = gridRef.current;
      if (!grid) return;
      const heightById = new Map<string, number>();
      for (const element of measured) {
        const { height } = element.getBoundingClientRect();
        const id = element.dataset["tile"];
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
    return { row, pixelsToRowEnd: masonry.endOf(row) - top };
  };
  useSavedPlace(layout, tileAtTop);
  const startedLayout = useRef<string | null>(null);
  const goToPlace = useEffectEvent(() => {
    const target = placeRef.current?.target;
    if (!target) return;
    const { top, inRows } = target;
    const listTop = window.scrollY - topOfWindow();
    const start = inRows?.layout === layout ? inRows : undefined;
    const isInList = start !== undefined && start.row < ids.length;
    const isFirstTime = startedLayout.current !== layout;
    startedLayout.current = layout;
    if (isFirstTime) {
      window.scrollTo({ top });
      if (isInList) masonry.startAt(start.row, Math.max(0, topOfWindow()) + start.pixelsToRowEnd);
    }
    if (isInList)
      window.scrollTo({ top: listTop + masonry.endOf(start.row) - start.pixelsToRowEnd });
    else if (showsTiles) window.scrollTo({ top });
    if (isFirstTime && showsTiles) show([]);
    if (start || !showsTiles) return;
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
    const mounted = new Map(
      [...grid.querySelectorAll<HTMLElement>("[data-tile]")].flatMap((element) => {
        const id = element.dataset["tile"];
        return id === undefined ? [] : [[id, element] as const];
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
