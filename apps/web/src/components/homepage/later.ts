import { startTransition, useEffect, useRef, useState } from "react";
import { firstDrawn } from "@/components/homepage/showcase/use-stage";
import { reportDefect } from "@/lib/as-panic";

/** Far enough ahead that a reader who scrolls does not meet an empty tile. */
const AHEAD = "1400px";

/** One place of the page whose content comes after the first screen. */
type Place = {
  /** Gets what the content needs, without drawing anything. */
  readonly load: () => Promise<void>;
  /** Draws the content out of the layout, where the place allows that. */
  readonly draw: () => Promise<void>;
  /** Puts the content into the page. */
  readonly show: () => Promise<void>;
};

/** The places that nothing is drawn for yet, from the top of the page down. */
const waiting = new Set<Place>();

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

/** The browser's next free moment. Safari does not tell, so there it is a short pause. */
const freeMoment = () =>
  "requestIdleCallback" in window
    ? new Promise<void>((resolve) => {
        window.requestIdleCallback(() => resolve(), { timeout: 500 });
      })
    : pause(50);

const nextFrame = () =>
  new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

let turn: Promise<unknown> = Promise.resolve();

/** Shows one place at a time, each in a frame of its own. Several at once hold the page still. */
async function inTurn(place: Place) {
  const before = turn;
  const { promise, resolve } = Promise.withResolvers<true>();
  turn = promise;
  await before;
  await place.show();
  await nextFrame();
  resolve(true);
}

/** Whoever comes to a place first fills it: the reader, or the page in its free moments. */
async function fill(place: Place) {
  if (!waiting.delete(place)) return;
  await place.load();
  await place.draw();
  void inTurn(place);
}

/** Longer than this the rest of the page does not wait for the first screen's shelf. */
const SETTLE_MS = 6000;

/** Fills the page one place at a time once the first screen is there, so a scroll finds all of it. */
export function useFillAhead() {
  useEffect(() => {
    let live = true;
    const fillAll = async () => {
      await Promise.race([firstDrawn, pause(SETTLE_MS)]);
      if (!live) return;
      for (const place of waiting) void place.load();
      for (const place of waiting) {
        await place.load();
        await freeMoment();
        if (!live) return;
        await fill(place);
      }
    };
    void fillAll();
    return () => {
      live = false;
    };
  }, []);
}

const onScreen = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

/** A demo goes through its first layouts in two frames, once the page's fonts are there. */
const settled = async () => {
  await document.fonts.ready;
  await nextFrame();
  await nextFrame();
  await nextFrame();
};

/** Settles once the element has a height. One that never gets any does not hold up the rest. */
const tall = (element: Element) =>
  Promise.race([
    new Promise<void>((resolve) => {
      const observer = new ResizeObserver((entries) => {
        if ((entries.at(-1)?.contentRect.height ?? 0) === 0) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(element);
    }),
    pause(1000),
  ]);

/** Content that cannot be loaded leaves its place empty. */
async function loadOrReport<Content>(load: () => Promise<Content>): Promise<Content | null> {
  try {
    return await load();
  } catch (error) {
    reportDefect(error);
    return null;
  }
}

/**
 * How a place holds its content. `aside` is out of the layout. `over` is laid out on top of the empty
 * place, which keeps its height until the content has its own.
 */
type Standing = "aside" | "over" | "in place";

type Tile<Content> = {
  readonly element: Element;
  readonly load: () => Promise<Content>;
  readonly startAside: boolean;
  /** Changes what the tile holds. Settles once that is in the page, or the tile is gone. */
  readonly put: (content: Content, standing: Standing) => Promise<void>;
  /** The element around the content, once there is any. */
  readonly holder: () => Element | null;
};

/** Watches for the reader and waits for the tile's turn, until the returned function is called. */
function openPlace<Content>({ element, load, startAside, put, holder }: Tile<Content>): () => void {
  let loading: Promise<Content | null> | null = null;
  let settling: ReturnType<typeof settled> | null = null;
  const loaded = () => (loading ??= loadOrReport(load));
  const place: Place = {
    load: async () => {
      await loaded();
    },
    draw: async () => {
      observer.disconnect();
      const content = await loaded();
      if (content === null || !startAside || onScreen(element)) return;
      await put(content, "aside");
      settling = settled();
    },
    show: async () => {
      const content = await loaded();
      if (content === null) return;
      if (settling !== null) {
        await settling;
        await put(content, "over");
        const held = holder();
        if (held) await tall(held);
      }
      await put(content, "in place");
    },
  };
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.at(-1)?.isIntersecting === true) void fill(place);
    },
    { rootMargin: AHEAD },
  );
  observer.observe(element);
  waiting.add(place);
  return () => {
    observer.disconnect();
    waiting.delete(place);
  };
}

/**
 * Loads content once the page is about to reach the element, or its turn comes, and keeps it. With
 * `startAside` it is drawn out of the layout first: a demo goes through several layouts as it starts, and
 * the browser then works out only the last one.
 */
export function useLater<Content>(load: () => Promise<Content>, startAside: boolean) {
  const placeRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{
    readonly content: Content;
    readonly standing: Standing;
  } | null>(null);
  const committed = useRef<() => void>(null);

  useEffect(() => {
    if (held !== null) committed.current?.();
  }, [held]);

  useEffect(() => {
    const element = placeRef.current;
    if (!element) return;
    let live = true;
    const close = openPlace({
      element,
      load,
      startAside,
      put: async (content, standing) => {
        if (!live) return;
        const { promise, resolve } = Promise.withResolvers<true>();
        committed.current = () => resolve(true);
        startTransition(() => setHeld({ content, standing }));
        await promise;
      },
      holder: () => contentRef.current,
    });
    return () => {
      live = false;
      close();
      committed.current?.();
    };
  }, [load, startAside]);

  return {
    placeRef,
    contentRef,
    content: held?.content ?? null,
    standing: held?.standing ?? "in place",
  };
}
