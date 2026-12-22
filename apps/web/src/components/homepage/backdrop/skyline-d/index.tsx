import { useEffect, useRef } from "react";
import { CATCH_MS, catchLevel } from "@/components/homepage/dither";
import { mixed } from "@/components/homepage/mix";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "../backdrop";
import type { AddDetail } from "../backdrop";
import { throwLight } from "./glow";
import { layOut } from "./layout";
import type { Fit, Street } from "./layout";
import { createMixDay, createMixNight } from "./mix";
import { loadMixAssets } from "./mix/assets";
import { createNight, paintDay } from "./paint";
import type { Day, Night } from "./paint";
import { loadAssets } from "./plate";
import type { SkylineAssets, Theme } from "./plate";
import "./skyline-d.css";

/** Keeps the exact beloved baseline dot size, snapped to whole device pixels so dots stay square. */
function dotSize(width: number): number {
  const ratio = window.devicePixelRatio || 1;
  const ideal =
    width < 640 ? 2.75 : Math.max(Math.min(4.75, Math.max(3, width / 400)), width / 640);
  return Math.round(ideal * ratio) / ratio;
}

const WORDS_HALF = 430;
/** Signs that stutter on as the page opens, across left, right, and center skyline. */
const LATE = [2, 6, 4, 1] as const;
/** Signs that restart when the hero sentence adds figures. */
const RESTART = [1, 6, 2, 4, 14, 11, 21, 8] as const;
const GLINT_MS = 520;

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
  const mix = mixed();
  let night: Night | undefined;
  let day: Day | undefined;
  let request = 0;
  let sizing = 0;
  let onScreen = true;
  let dayGlintAt = -GLINT_MS;
  let gone = false;
  let lastPaint = 0;

  const paint = (now: number) => {
    request = 0;
    if (gone || !street || !context) return;
    const theme = themeNow();
    if (theme !== loadedTheme) {
      syncTheme();
      return;
    }

    const catching = [...switched.values()].some((at) => now - at < CATCH_MS);
    const glinting = theme === "light" && now - dayGlintAt < GLINT_MS;
    const phase = still ? -1 : (now - opened) / 1000;

    // Steady 20 fps for calm ambient train/traffic/shimmer; full 60 fps during sign catches
    if (catching || glinting || now - lastPaint >= 48 || lastPaint === 0) {
      lastPaint = now;
      if (theme === "dark") {
        night?.paint(
          pixels,
          (id) => {
            const at = switched.get(id);
            return at === undefined ? 1 : catchLevel(now - at);
          },
          phase,
        );
      } else {
        const elapsed = now - dayGlintAt;
        const glint =
          elapsed >= 0 && elapsed < GLINT_MS ? Math.sin((elapsed / GLINT_MS) * Math.PI) : 0;
        day?.(pixels, phase, glint);
      }
      context.putImageData(frame, 0, 0);
    }

    if (!still && onScreen && !document.hidden) wake();
  };

  const wake = () => {
    if (gone) return;
    request ||= requestAnimationFrame(paint);
  };

  const fit = () => {
    if (gone || !assets || !loadedTheme) return;
    const dot = dotSize(section.clientWidth);
    const next = layOut(assets, measure(section, dot), loadedTheme);
    street = next;
    canvas.width = next.columns;
    canvas.height = next.rows;
    canvas.style.width = `${next.columns * dot}px`;
    canvas.style.height = `${next.rows * dot}px`;
    frame = new ImageData(next.columns, next.rows);
    pixels = new Uint32Array(frame.data.buffer);
    night = undefined;
    day = undefined;
    if (loadedTheme === "light") {
      day = mix ? createMixDay(next) : (...args) => paintDay(next, ...args);
    } else if (mix) {
      night = createMixNight(next);
    } else {
      const { grid, all } = throwLight(next);
      night = createNight(next, grid, all);
    }
    lastPaint = 0;
    paint(performance.now());
  };

  const syncTheme = () => {
    const nextTheme = themeNow();
    const load = mix ? loadMixAssets : loadAssets;
    load(nextTheme, (loaded) => {
      if (gone || themeNow() !== nextTheme) return;
      assets = loaded;
      loadedTheme = nextTheme;
      fit();
    });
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
    else syncTheme();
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
  syncTheme();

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

/** Akihabara's main corner and real skyline: complete neon glow & wet reflections by night,
    crisp true-color Tokyo daylight & living street by day. */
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
