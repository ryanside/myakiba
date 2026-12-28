import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./stage.css";
import { checkSeam, createActForRun, reportUnlessStopped } from "./act";
import type { Script } from "./act";
import { Cursor } from "./cursor";
import type { CursorKind, CursorStyle } from "./cursor";
import { Keycaps } from "./keys";
import type { Keys, KeysAt } from "./keys";
import type { Layout, Theme } from "./looks";
import {
  EMPTY,
  isAnchor,
  isPerLayout,
  nameOf,
  rectWithoutOwnScale,
  rectWithoutStageScale,
  sameRects,
  stageSpace,
} from "./measure";
import type { Point, Rect, Target } from "./measure";
import { StillContext, useReducedMotion } from "./reduced-motion";
import { useCursorIdle } from "./use-cursor-idle";
import { isDev, warn } from "./util";

declare global {
  interface Window {
    __stageshow?: { slow?: number; theme?: Theme };
  }
}

type Play = "loop" | "once";

export interface StageProps<S> {
  width: number;
  height: number;
  initial?: S;
  script?: Script<S>;
  poster?: S;
  cursor?: {
    at: Target | { wide: Target; compact: Target };
    style?: CursorStyle;
  };
  play?: Play;
  compact?: { below: number; width: number; height: number };
  keys?: KeysAt;
  theme?: Theme;
  className?: string;
  children: (s: S, rect: (name: string) => Rect, layout: Layout) => ReactNode;
}

const NONE = {};
const CENTER = { x: 0.5, y: 0.5 };

const MEASURES_PER_FRAME = 4;
const FAR_IN_WINDOWS = 0.5;

const dropLayersWhenFar = (fit: Element, stage: Element) => {
  const { top, bottom } = fit.getBoundingClientRect();
  const far = FAR_IN_WINDOWS * innerHeight;
  stage.toggleAttribute("data-without-layers", bottom < -far || top > innerHeight + far);
};

function useFrameBudget(perFrame: number, work: () => void): () => void {
  const budget = useRef({ spent: 0, frame: 0, owed: false });
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(budget.current.frame);
      budget.current = { spent: 0, frame: 0, owed: false };
    },
    [],
  );
  return useCallback(() => {
    const now = budget.current;
    if (!now.frame)
      now.frame = requestAnimationFrame(() => {
        now.spent = 0;
        now.frame = 0;
        if (!now.owed) return;
        now.owed = false;
        work();
      });
    if (now.spent >= perFrame) {
      now.owed = true;
      return;
    }
    now.spent++;
    work();
  }, [perFrame, work]);
}

function useSettling(layout: Layout): boolean {
  const [settled, setSettled] = useState<Layout | null>(null);
  useLayoutEffect(() => {
    let mounted = true;
    let frame = 0;
    const settleAfterPaint = () => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (mounted) setSettled(layout);
        });
      });
    };
    const settleAfterFonts = async () => {
      await document.fonts.ready;
      if (mounted) settleAfterPaint();
    };
    if (document.fonts.status === "loaded") settleAfterPaint();
    else void settleAfterFonts();
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
    };
  }, [layout]);
  return settled !== layout;
}

function aimAt(
  root: HTMLElement | null,
  target: Target,
  layout: Layout,
  scale: number,
  fallback: Point,
): Point {
  const t = isPerLayout(target) ? target[layout] : target;
  const name = nameOf(t);
  if (name === null) return t as Point;
  const el = root?.querySelector<HTMLElement>(`[data-target="${name}"]`);
  if (!root || !el) {
    warn(`no element with data-target="${name}"`);
    return fallback;
  }
  const r = rectWithoutStageScale(root, el, scale);
  const f = isAnchor(t) ? t : CENTER;
  return { x: r.x + r.width * f.x, y: r.y + r.height * f.y };
}

export function Stage<S extends object>({
  width,
  height,
  initial = NONE as S,
  script,
  poster,
  cursor,
  play = "loop",
  compact,
  keys: keysAt = "bottom",
  theme: themeProp = "light",
  className,
  children,
}: StageProps<S>) {
  const [layout, setLayout] = useState<Layout>("wide");
  const layoutRef = useRef(layout);
  const [grows, setGrows] = useState(false);
  const designW = layout === "compact" && compact ? compact.width : width;
  const designH = layout === "compact" && compact ? compact.height : height;

  const fitRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const still = !script || reduced;

  const [state, setState] = useState<S>(() => (still && poster ? poster : initial));
  const stateRef = useRef(state);
  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const film = window.__stageshow ?? {};
  const speed = 1 / (film.slow ?? 1);
  const theme = film.theme ?? themeProp;
  const [kind, setKind] = useState<CursorKind>("pointer");
  const kindRef = useRef(kind);
  const [keys, setKeys] = useState<Keys>({ id: 0, caps: [], show: false, down: false });
  const [lastKeys, setLastKeys] = useState<Keys | null>(null);
  const keysRef = useRef(keys);
  const pos = useRef<Point>({ x: 0, y: 0 });
  const readCursorKindRef = useRef<((p: Point) => void) | null>(null);
  const [inset, setInset] = useState(0);
  const hasMarkedCursors = useRef(false);
  const dragging = useRef(false);
  const hovered = useRef<HTMLElement | null>(null);
  const latestProps = useRef({ cursor, initial });

  useLayoutEffect(() => {
    layoutRef.current = layout;
    stateRef.current = state;
    scaleRef.current = scale;
    kindRef.current = kind;
    keysRef.current = keys;
    latestProps.current = { cursor, initial };
  });

  const compactBelow = compact?.below;
  const compactWidth = compact?.width;
  useLayoutEffect(() => {
    const fit = fitRef.current;
    if (!fit) return;
    const measure = () => {
      if (rootRef.current) dropLayersWhenFar(fit, rootRef.current);
      const w = fit.clientWidth;
      const narrow = compactBelow !== undefined && w < compactBelow;
      const next: Layout = narrow ? "compact" : "wide";
      setLayout(next);
      const grow = !!fit.parentElement?.closest("[data-ss-fill]");
      setGrows(grow);
      const dw = narrow ? (compactWidth ?? width) : width;
      const s = Math.min(grow ? 2 : 1, w / dw);
      setScale(s);
      setInset(Math.max(0, (w - dw * s) / 2));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(fit);
    return () => ro.disconnect();
  }, [width, compactBelow, compactWidth]);

  const [rects, setRects] = useState<Record<string, Rect>>({});
  const measureAll = useCallback(() => {
    const root = rootRef.current;
    const out: Record<string, Rect> = {};
    if (!root) return out;
    const targets = root.querySelectorAll<HTMLElement>("[data-target]");
    if (!targets.length) return out;
    const space = stageSpace(root, scaleRef.current);
    targets.forEach((el) => {
      const name = el.dataset.target;
      if (name !== undefined) out[name] = rectWithoutOwnScale(root, el, scaleRef.current, space);
    });
    return out;
  }, []);
  const updateRects = useCallback(() => {
    const next = measureAll();
    setRects((prev) => (sameRects(prev, next) ? prev : next));
  }, [measureAll]);
  const remeasure = useFrameBudget(MEASURES_PER_FRAME, updateRects);
  useLayoutEffect(remeasure);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.addEventListener("transitionend", remeasure);
    root.addEventListener("animationend", remeasure);
    return () => {
      root.removeEventListener("transitionend", remeasure);
      root.removeEventListener("animationend", remeasure);
    };
  }, [remeasure]);
  const rectFor = useCallback((name: string) => rects[name] ?? EMPTY, [rects]);

  const settling = useSettling(layout);

  const cursorIdle = useCursorIdle(rootRef, cursorRef);
  const place = useCallback(
    (p: Point) => {
      pos.current = p;
      cursorIdle.moved(p);
      if (cursorRef.current) cursorRef.current.style.transform = `translate(${p.x}px, ${p.y}px)`;
    },
    [cursorIdle],
  );

  const resolve = useCallback(
    (t: Target): Point =>
      aimAt(rootRef.current, t, layoutRef.current, scaleRef.current, pos.current),
    [],
  );

  useLayoutEffect(() => {
    const rest = latestProps.current.cursor?.at;
    if (rest !== undefined && !cursorIdle.isPlaying())
      place(aimAt(rootRef.current, rest, layout, scale, pos.current));
  }, [scale, layout, place, cursorIdle]);

  const resetFrame = useRef(0);
  const cancelReset = useCallback(() => {
    cancelAnimationFrame(resetFrame.current);
    resetFrame.current = 0;
  }, []);
  const reset = useCallback(() => {
    cancelReset();
    const { cursor: rest, initial: start } = latestProps.current;
    dragging.current = false;
    setState(start);
    setKind("pointer");
    setKeys((k) => ({ ...k, show: false, down: false }));
    setLastKeys(null);
    const root = rootRef.current;
    root?.querySelectorAll<HTMLElement>("[data-hover],[data-pressed]").forEach((el) => {
      delete el.dataset.hover;
      delete el.dataset.pressed;
    });
    if (root) delete root.dataset.mark;
    const cursorEl = cursorRef.current;
    if (cursorEl) delete cursorEl.dataset.pressed;
    hovered.current = null;
    if (!rest) return;
    resetFrame.current = requestAnimationFrame(() => {
      resetFrame.current = 0;
      place(resolve(rest.at));
      readCursorKindRef.current?.(pos.current);
    });
  }, [cancelReset, place, resolve]);

  useEffect(() => {
    const stage = rootRef.current;
    const root = fitRef.current;
    if (!stage || !root) return;
    if (still || !script) {
      reset();
      delete stage.dataset.offscreen;
      return cancelReset;
    }
    reset();
    let ctrl: AbortController | null = null;
    let onScreen = false;
    let done = false;

    const start = () => {
      if (ctrl || done || !onScreen || document.hidden) return;
      cancelReset();
      const { cursor: rest } = latestProps.current;
      if (rest) place(resolve(rest.at));
      ctrl = new AbortController();
      const signal = ctrl.signal;
      cursorIdle.watch();
      const act = createActForRun<S>(signal, {
        rootRef,
        cursorRef,
        pos,
        hovered,
        kindRef,
        keysRef,
        dragging,
        hasMarkedCursors,
        readCursorKindRef,
        scaleRef,
        speed,
        layout,
        resolve,
        place,
        setState,
        setKind,
        setKeys,
        setLastKeys,
      });
      const run = async () => {
        try {
          for (;;) {
            cursorIdle.beginLoop();
            await script(act);
            if (play === "once") break;
            if (isDev()) {
              const { cursor: end, initial: first } = latestProps.current;
              checkSeam(stateRef.current, first, pos.current, end ? resolve(end.at) : null);
            }
            if (signal.aborted) return;
          }
          if (signal.aborted) return;
          done = true;
          cursorIdle.finish();
        } catch (error) {
          reportUnlessStopped(error);
          if (signal.aborted) return;
          ctrl = null;
          cursorIdle.unwatch();
        }
      };
      void run();
    };
    const stop = () => {
      if (done) return;
      cursorIdle.unwatch();
      if (!ctrl) return;
      ctrl.abort();
      ctrl = null;
      reset();
    };

    const markOffscreen = () => {
      if (!onScreen || document.hidden) stage.dataset.offscreen = "";
      else delete stage.dataset.offscreen;
    };
    markOffscreen();
    const io = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      onScreen = entry.isIntersecting;
      markOffscreen();
      if (onScreen) start();
      else stop();
    });
    io.observe(root);
    const onScroll = () => dropLayersWhenFar(root, stage);
    window.addEventListener("scroll", onScroll, { passive: true });
    const onVisibility = () => {
      markOffscreen();
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      cursorIdle.unwatch();
      ctrl?.abort();
      ctrl = null;
      readCursorKindRef.current = null;
      cancelReset();
    };
  }, [still, script, play, layout, speed, reset, cancelReset, place, resolve, cursorIdle]);

  const seen = useRef(state);
  useLayoutEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (latestProps.current.cursor && !still && !dragging.current)
      readCursorKindRef.current?.(pos.current);
  });

  const scene = still ? (poster ?? initial) : state;

  return (
    <div
      ref={fitRef}
      className={`ss-fit${className ? ` ${className}` : ""}`}
      style={{ maxWidth: grows ? undefined : width, height: designH * scale }}
    >
      <div
        ref={rootRef}
        className="ss-stage"
        data-still={still || undefined}
        data-placing={settling || undefined}
        data-theme={theme}
        data-layout={layout}
        style={{
          width: designW,
          height: designH,
          marginLeft: inset || undefined,
          transform: `scale(${scale})`,
        }}
      >
        <StillContext.Provider value={still}>
          {children(scene, rectFor, layout)}
        </StillContext.Provider>
        {script && <Keycaps rows={[lastKeys, keys]} at={keysAt} />}
        {cursor && (!script || !still) && (
          <Cursor cursorRef={cursorRef} style={cursor.style} kind={kind} />
        )}
      </div>
    </div>
  );
}
