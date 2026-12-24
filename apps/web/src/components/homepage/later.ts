import { startTransition, useEffect, useRef, useState } from "react";
import { reportDefect } from "@/lib/as-panic";
import { pause } from "@/lib/pause";

const AHEAD = "1400px";

type Place = {
  readonly load: () => Promise<void>;
  readonly draw: () => Promise<void>;
  readonly show: () => Promise<void>;
};

const nextFrame = () =>
  new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

let turn: Promise<unknown> = Promise.resolve();

async function inTurn(place: Place) {
  const before = turn;
  const { promise, resolve } = Promise.withResolvers<true>();
  turn = promise;
  await before;
  await place.show();
  await nextFrame();
  resolve(true);
}

async function fill(place: Place) {
  await place.load();
  await place.draw();
  void inTurn(place);
}

const onScreen = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

const settled = async () => {
  await document.fonts.ready;
  await nextFrame();
  await nextFrame();
  await nextFrame();
};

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

async function loadOrReport<Content>(load: () => Promise<Content>): Promise<Content | null> {
  try {
    return await load();
  } catch (error) {
    reportDefect(error);
    return null;
  }
}

type Standing = "aside" | "over" | "in place";

type Tile<Content> = {
  readonly element: Element;
  readonly load: () => Promise<Content>;
  readonly startAside: boolean;
  readonly put: (content: Content, standing: Standing) => Promise<void>;
  readonly holder: () => Element | null;
};

function openPlace<Content>({ element, load, startAside, put, holder }: Tile<Content>): () => void {
  let loading: Promise<Content | null> | null = null;
  let settling: ReturnType<typeof settled> | null = null;
  const loaded = () => (loading ??= loadOrReport(load));
  const place: Place = {
    load: async () => {
      await loaded();
    },
    draw: async () => {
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
      if (entries.at(-1)?.isIntersecting !== true) return;
      observer.disconnect();
      void fill(place);
    },
    { rootMargin: AHEAD },
  );
  // A row that swipes clips its later tiles, so they come near with the row.
  observer.observe(element.closest(".home-swipe") ?? element);
  return () => observer.disconnect();
}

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
