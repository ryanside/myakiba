import { useEffect, useRef } from "react";
import { CATCH_MS, catchLevel } from "@/components/homepage/dither";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "../backdrop";
import type { AddDetail } from "../backdrop";
import { layOut } from "./layout";
import type { Fit, Street } from "./layout";
import { createDay, createNight } from "./paint";
import type { Day, Night } from "./paint";
import { loadAssets } from "./plate";
import type { SkylineAssets, Theme } from "./plate";

/** From the app window's top down to the street's edge, in pixels of the picture. */
const FALL = 195;

/** The picture's pixel, snapped to whole device pixels so each one stays square. It shrinks where the
    app window is short, so the road always starts behind the window and never under it. */
function dotSize(section: HTMLElement): number {
  const width = section.clientWidth;
  if (width < 640) return 2;
  const app = section.querySelector("[data-hero-window]")?.clientHeight ?? 0;
  const ratio = window.devicePixelRatio || 1;
  const dot = Math.min(Math.max(3, width / 640), (app - 40) / FALL);
  return Math.max(1, Math.round(dot * ratio) / ratio);
}

const WORDS_HALF = 430;
/** Signs that stutter on as the page opens, across left, right, and center skyline. */
const LATE = [2, 6, 4, 1] as const;
/** Signs that restart when the hero sentence adds figures. */
const RESTART = [1, 6, 2, 4, 14, 11, 21, 8] as const;
const GLINT_MS = 520;
/** Between two paints while only the wet road moves. */
const CALM_MS = 48;

const themeNow = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

function measure(section: HTMLElement, dot: number): Fit {
  const origin = section.getBoundingClientRect();
  const app = section.querySelector("[data-hero-window]")?.getBoundingClientRect();
  const words = section.querySelector("[data-hero-words]")?.getBoundingClientRect();
  const down = (y: number | undefined) => Math.round(((y ?? origin.top) - origin.top) / dot);
  return {
    columns: Math.ceil(section.clientWidth / dot),
    rows: Math.ceil(section.clientHeight / dot),
    ledge: down(app?.top),
    words: { top: down(words?.top), bottom: down(words?.bottom), half: WORDS_HALF / dot },
  };
}

function start(canvas: HTMLCanvasElement, section: HTMLElement, still: boolean) {
  const context = canvas.getContext("2d");
  const root = document.documentElement;
  const switched = new Map<number, number>();
  const opened = performance.now();
  if (!still) {
    for (const [i, id] of LATE.entries()) switched.set(id, opened + 420 + i * 240);
  }

  let assets: SkylineAssets | undefined;
  let loadedTheme: Theme | undefined;
  let street: Street | undefined;
  let frame = new ImageData(1, 1);
  let pixels = new Uint32Array(frame.data.buffer);
  let night: Night | undefined;
  let day: Day | undefined;
  let request = 0;
  let sizing = 0;
  let onScreen = true;
  let dayGlintAt = -GLINT_MS;
  let gone = false;
  let lastPaint = -CALM_MS;

  const paint = (now: number) => {
    request = 0;
    if (gone || !street || !context) return;
    const theme = themeNow();
    if (theme !== loadedTheme) {
      void showTheme();
      return;
    }

    const catching = [...switched.values()].some((at) => now - at < CATCH_MS);
    const sinceGlint = now - dayGlintAt;
    const glinting = theme === "light" && sinceGlint < GLINT_MS;
    if (catching || glinting || now - lastPaint >= CALM_MS) {
      lastPaint = now;
      if (theme === "dark") {
        night?.paint(
          pixels,
          (id) => {
            const at = switched.get(id);
            return at === undefined ? 1 : catchLevel(now - at);
          },
          still ? 0 : (now - opened) / 1000,
        );
      } else {
        day?.(pixels, glinting ? Math.sin((sinceGlint / GLINT_MS) * Math.PI) : 0);
      }
      context.putImageData(frame, 0, 0);
    }

    const moving = theme === "dark" || glinting;
    if (moving && !still && onScreen && !document.hidden) wake();
  };

  const wake = () => {
    if (gone) return;
    request ||= requestAnimationFrame(paint);
  };

  const fit = () => {
    if (gone || !assets || !loadedTheme) return;
    const dot = dotSize(section);
    const next = layOut(assets, measure(section, dot));
    street = next;
    canvas.width = next.columns;
    canvas.height = next.rows;
    canvas.style.width = `${next.columns * dot}px`;
    canvas.style.height = `${next.rows * dot}px`;
    frame = new ImageData(next.columns, next.rows);
    pixels = new Uint32Array(frame.data.buffer);
    night = loadedTheme === "dark" ? createNight(next) : undefined;
    day = loadedTheme === "light" ? createDay(next) : undefined;
    lastPaint = -CALM_MS;
    paint(performance.now());
  };

  const showTheme = async () => {
    const next = themeNow();
    try {
      const loaded = await loadAssets(next);
      if (gone || themeNow() !== next) return;
      assets = loaded;
      loadedTheme = next;
      fit();
    } catch (error) {
      reportError(error);
    }
  };

  const onSize = () => {
    cancelAnimationFrame(sizing);
    sizing = requestAnimationFrame(fit);
  };

  let turn = 0;
  const onAdd = (event: Event) => {
    const { figures } = (event as CustomEvent<AddDetail>).detail;
    const now = performance.now();
    if (themeNow() === "dark") {
      for (const i of figures.keys()) {
        const id = RESTART[turn % RESTART.length];
        if (id !== undefined) switched.set(id, now + i * 160);
        turn++;
      }
    } else {
      dayGlintAt = now;
    }
    wake();
  };

  const onVisibility = () => {
    if (!document.hidden && onScreen) wake();
  };

  const themes = new MutationObserver(() => {
    if (themeNow() === loadedTheme) wake();
    else void showTheme();
  });
  const sizes = new ResizeObserver(onSize);
  const sight = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    if (onScreen && !document.hidden) wake();
  });

  themes.observe(root, { attributeFilter: ["class"] });
  sizes.observe(section);
  sight.observe(section);
  document.addEventListener("visibilitychange", onVisibility);
  if (!still) window.addEventListener(ADD_EVENT, onAdd);
  void showTheme();

  return () => {
    gone = true;
    cancelAnimationFrame(request);
    cancelAnimationFrame(sizing);
    themes.disconnect();
    sizes.disconnect();
    sight.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener(ADD_EVENT, onAdd);
  };
}

/** Akihabara's main corner: neon on a wet crossing by night, the same street in the sun by day. */
export default function SkylineD() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.closest("section");
    if (!canvas || !section) return;
    return start(canvas, section, reduce);
  }, [reduce]);

  return (
    <canvas ref={ref} className="absolute top-0 left-0 max-w-none [image-rendering:pixelated]" />
  );
}
