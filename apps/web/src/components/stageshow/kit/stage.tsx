import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./stage.css";
import { checkSeam, createAct, StoppedError } from "./act";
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
  rectOf,
  sameRects,
  stageSpace,
  targetRectOf,
} from "./measure";
import type { Point, Rect, Target } from "./measure";
import { StillContext, useReducedMotion } from "./reduced-motion";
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

const markFar = (fit: Element, stage: Element) => {
  const { top, bottom } = fit.getBoundingClientRect();
  stage.toggleAttribute("data-far", bottom < -innerHeight / 2 || top > 1.5 * innerHeight);
};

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
  const r = rectOf(root, el, scale);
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
  const autoRef = useRef<((p: Point) => void) | null>(null);
  const [inset, setInset] = useState(0);
  const autoUsed = useRef(false);
  const dragging = useRef(false);
  const hovered = useRef<HTMLElement | null>(null);
  const live = useRef({ cursor, initial });

  useLayoutEffect(() => {
    layoutRef.current = layout;
    stateRef.current = state;
    scaleRef.current = scale;
    kindRef.current = kind;
    keysRef.current = keys;
    live.current = { cursor, initial };
  });

  const compactBelow = compact?.below;
  const compactWidth = compact?.width;
  useLayoutEffect(() => {
    const fit = fitRef.current;
    if (!fit) return;
    const measure = () => {
      if (rootRef.current) markFar(fit, rootRef.current);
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
      if (name !== undefined) out[name] = targetRectOf(root, el, scaleRef.current, space);
    });
    return out;
  }, []);
  const passes = useRef({ n: 0, frame: 0, owed: false });
  const remeasure = useCallback(() => {
    const p = passes.current;
    if (!p.frame)
      p.frame = requestAnimationFrame(() => {
        p.n = 0;
        p.frame = 0;
        if (!p.owed) return;
        p.owed = false;
        const next = measureAll();
        setRects((prev) => (sameRects(prev, next) ? prev : next));
      });
    if (p.n >= 4) {
      p.owed = true;
      return;
    }
    p.n++;
    const next = measureAll();
    setRects((prev) => (sameRects(prev, next) ? prev : next));
  }, [measureAll]);
  useLayoutEffect(remeasure);
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(passes.current.frame);
      passes.current = { n: 0, frame: 0, owed: false };
    },
    [],
  );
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

  const [placed, setPlaced] = useState<Layout | null>(null);
  const settling = placed !== layout;
  useLayoutEffect(() => {
    let mounted = true;
    let frame = 0;
    const release = () => {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (mounted) setPlaced(layout);
        });
      });
    };
    const afterFonts = async () => {
      await document.fonts.ready;
      if (mounted) release();
    };
    if (document.fonts.status === "loaded") release();
    // fonts.ready only ever resolves, so void loses nothing here
    else void afterFonts();
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
    };
  }, [layout]);

  const active = useRef(0);
  const loopAt = useRef(0);
  const moved = useRef(false);
  const firstMove = useRef<number | null>(null);
  const place = useCallback((p: Point) => {
    if (
      loopAt.current &&
      !moved.current &&
      Math.hypot(p.x - pos.current.x, p.y - pos.current.y) > 0.5
    ) {
      moved.current = true;
      firstMove.current ??= performance.now() - loopAt.current;
    }
    pos.current = p;
    active.current = performance.now();
    const el = cursorRef.current;
    if (!el) return;
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    delete el.dataset.idle;
  }, []);

  const resolve = useCallback(
    (t: Target): Point =>
      aimAt(rootRef.current, t, layoutRef.current, scaleRef.current, pos.current),
    [],
  );

  useLayoutEffect(() => {
    const rest = live.current.cursor?.at;
    if (rest !== undefined && !loopAt.current)
      place(aimAt(rootRef.current, rest, layout, scale, pos.current));
  }, [scale, layout, place]);

  const resetFrame = useRef(0);
  const cancelReset = useCallback(() => {
    cancelAnimationFrame(resetFrame.current);
    resetFrame.current = 0;
  }, []);
  const reset = useCallback(() => {
    cancelReset();
    const { cursor: rest, initial: start } = live.current;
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
      autoRef.current?.(pos.current);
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

    const IDLE = 4000;
    const LEAD = 1200;
    let idleTimer = 0;
    let revealTimer = 0;
    const watchIdle = () => {
      window.clearInterval(idleTimer);
      if (!live.current.cursor) return;
      active.current = performance.now();
      idleTimer = window.setInterval(() => {
        const el = cursorRef.current;
        if (!el) return;
        const now = performance.now();
        if (!moved.current) {
          if (firstMove.current === null && now - active.current > LEAD) el.dataset.idle = "";
          return;
        }
        if ("pressed" in el.dataset || rootRef.current?.querySelector("[data-hover]"))
          active.current = now;
        else if (now - active.current > IDLE) el.dataset.idle = "";
      }, 150);
    };
    const beginLoop = () => {
      loopAt.current = performance.now();
      moved.current = false;
      window.clearTimeout(revealTimer);
      const el = cursorRef.current;
      const wait = firstMove.current;
      if (!el || wait === null || wait <= LEAD) return;
      el.dataset.idle = "";
      revealTimer = window.setTimeout(() => delete el.dataset.idle, wait - 400);
    };
    const unwatchIdle = () => {
      window.clearInterval(idleTimer);
      window.clearTimeout(revealTimer);
      loopAt.current = 0;
      const el = cursorRef.current;
      if (el) delete el.dataset.idle;
    };
    const finishIdle = () => {
      window.clearInterval(idleTimer);
      window.clearTimeout(revealTimer);
      const el = cursorRef.current;
      const held = () => (el && "pressed" in el.dataset) || stage.querySelector("[data-hover]");
      if (!live.current.cursor || !el || "idle" in el.dataset || held()) return;
      const delay = (moved.current ? IDLE : LEAD) - (performance.now() - active.current);
      revealTimer = window.setTimeout(
        () => {
          if (!held()) el.dataset.idle = "";
        },
        Math.max(0, delay),
      );
    };

    const start = () => {
      if (ctrl || done || !onScreen || document.hidden) return;
      cancelReset();
      const { cursor: rest } = live.current;
      if (rest) place(resolve(rest.at));
      ctrl = new AbortController();
      const signal = ctrl.signal;
      watchIdle();
      const act = createAct<S>(signal, {
        rootRef,
        cursorRef,
        pos,
        hovered,
        kindRef,
        keysRef,
        dragging,
        autoUsed,
        autoRef,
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
        for (;;) {
          beginLoop();
          try {
            await script(act);
          } catch (error) {
            if (error instanceof StoppedError) return;
            console.error("[stageshow] script error", error);
            ctrl = null;
            unwatchIdle();
            return;
          }
          if (play !== "loop") break;
          if (isDev()) {
            const { cursor: end, initial: first } = live.current;
            checkSeam(stateRef.current, first, pos.current, end ? resolve(end.at) : null);
          }
          if (signal.aborted) break;
        }
        if (play === "once" && !signal.aborted) {
          done = true;
          finishIdle();
        }
      };
      void run();
    };
    const stop = () => {
      if (done) return;
      unwatchIdle();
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
    // Runs before the scrolled frame paints, so even a jump lands on a stage
    // that has its layers back.
    const onScroll = () => markFar(root, stage);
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
      unwatchIdle();
      ctrl?.abort();
      ctrl = null;
      autoRef.current = null;
      cancelReset();
    };
  }, [still, script, play, layout, speed, reset, cancelReset, place, resolve]);

  const seen = useRef(state);
  useLayoutEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (live.current.cursor && !still && !dragging.current) autoRef.current?.(pos.current);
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
