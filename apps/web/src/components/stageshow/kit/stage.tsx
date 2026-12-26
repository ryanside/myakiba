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
    /** film.mjs can slow every stage down (--slow) and film any stage dark (--dark). */
    __stageshow?: { slow?: number; theme?: Theme };
  }
}

// The stage: fits a design-size scene into its container, runs the script
// while it is on screen, and draws the cursor and keycaps over the scene.
// The script API is act.ts, the cursor cursor.tsx and measuring measure.ts.

/** loop: repeats while on screen. once: plays when first seen, then holds the end. */
type Play = "loop" | "once";

export interface StageProps<S> {
  /** Design size. The stage scales down to fit its container. Inside a host marked data-ss-fill it also grows past it (up to 2x). */
  width: number;
  height: number;
  /** Scene state at the start of each loop. Statics can leave it out. */
  initial?: S;
  /** Loops while on screen. Leave out for a static illustration. */
  script?: Script<S>;
  /** The still frame shown under reduced motion or with no script. Defaults to initial. */
  poster?: S;
  /**
   * Where the cursor rests at the start of each loop, or where it sits in a
   * still. Leave out to hide it. Animated demos hide it in their reduced-motion
   * poster. `at` can differ by layout: { wide: ..., compact: ... }, for a stage
   * with a compact design.
   */
  cursor?: {
    at: Target | { wide: Target; compact: Target };
    style?: CursorStyle;
  };
  play?: Play;
  /**
   * A second, smaller design for narrow containers. Below `below` px of
   * container width the stage uses this size, the render's `layout` argument
   * and data-layout become 'compact', and the script restarts. Build the
   * compact scene as a tighter crop around the story, never the wide scene
   * shrunk.
   */
  compact?: { below: number; width: number; height: number };
  /** Where keycaps from act.key appear. */
  keys?: KeysAt;
  theme?: Theme;
  className?: string;
  /** `layout` is 'wide' or 'compact' (see `compact`). */
  children: (s: S, rect: (name: string) => Rect, layout: Layout) => ReactNode;
}

const NONE = {};
const CENTER = { x: 0.5, y: 0.5 };

// More than half a window away, a stage gives up its layers (stage.css).
const markFar = (fit: Element, stage: Element) => {
  const { top, bottom } = fit.getBoundingClientRect();
  stage.toggleAttribute("data-far", bottom < -innerHeight / 2 || top > 1.5 * innerHeight);
};

// Where a target is, in stage pixels, for the layout showing. A name aims at
// its element's center, an anchor at a fraction of its box, a point is itself.
function aimAt(
  root: HTMLElement | null,
  target: Target,
  layout: Layout,
  scale: number,
  fallback: Point,
): Point {
  // One target per layout, as cursor.at takes it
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
  // The cursor's kind follows what's under it after every commit too, so a
  // hand doesn't linger when the link it was over slides away. Not mid-drag:
  // the drag owns the kind until release.
  const autoRef = useRef<((p: Point) => void) | null>(null);
  const [inset, setInset] = useState(0);
  const autoUsed = useRef(false);
  const dragging = useRef(false);
  const hovered = useRef<HTMLElement | null>(null);
  // The props a running script reads. They are read when a run or a reset
  // needs them, so a parent that passes a new but equal object each render
  // never restarts the loop.
  const live = useRef({ cursor, initial });

  // The latest render, for the script, the timers it starts and the effects below
  useLayoutEffect(() => {
    layoutRef.current = layout;
    stateRef.current = state;
    scaleRef.current = scale;
    kindRef.current = kind;
    keysRef.current = keys;
    live.current = { cursor, initial };
  });

  // Fit: pick the layout from the container width, then scale its design
  // size into it.
  const compactBelow = compact?.below;
  const compactWidth = compact?.width;
  useLayoutEffect(() => {
    const fit = fitRef.current;
    if (!fit) return;
    const measure = () => {
      // A demo shown after it was hidden gets its place here, without a scroll
      if (rootRef.current) markFar(fit, rootRef.current);
      const w = fit.clientWidth;
      const narrow = compactBelow !== undefined && w < compactBelow;
      const next: Layout = narrow ? "compact" : "wide";
      setLayout(next);
      // A host wrapper marked data-ss-fill lets the stage grow past its design size, within reason
      const grow = !!fit.parentElement?.closest("[data-ss-fill]");
      setGrows(grow);
      const dw = narrow ? (compactWidth ?? width) : width;
      const s = Math.min(grow ? 2 : 1, w / dw);
      setScale(s);
      // A design narrower than its box (a compact layout, or a stage that has
      // stopped at its design size) sits in the middle of it, not at its left
      setInset(Math.max(0, (w - dw * s) / 2));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(fit);
    return () => ro.disconnect();
  }, [width, compactBelow, compactWidth]);

  // Rects of every data-target, in stage pixels, refreshed after each commit.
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
  // Something placed from rect() can itself be a target, and the two can
  // chase each other. Allow a few passes per frame, then wait for the next.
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
  // Things that slide or scale into place move after the commit that started
  // them, so measure again once they settle.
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

  // Placing: until the first measurements (after fonts load) have painted,
  // and again after a wide/compact switch, nothing transitions. Otherwise
  // anything placed from rect() would visibly travel from 0,0 into place.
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

  // When the cursor last did something; while a script plays, a cursor that
  // has sat still for longer than IDLE fades out until its next move
  const active = useRef(0);
  // Each loop: when it began, whether the cursor has moved yet, and (learned
  // from the first run) how long it waits before its first move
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

  // Rest the cursor at its start point, unless a script is running: then the
  // cursor is mid-story, and a resize must not send it back to rest
  useLayoutEffect(() => {
    const rest = live.current.cursor?.at;
    if (rest !== undefined && !loopAt.current)
      place(aimAt(rootRef.current, rest, layout, scale, pos.current));
  }, [scale, layout, place]);

  // Back to the start. Everything jumps, since nobody is watching.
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

  // Run the loop only while the stage is on screen and the tab is visible.
  useEffect(() => {
    const stage = rootRef.current;
    const root = fitRef.current;
    if (!stage || !root) return;
    if (still || !script) {
      reset();
      delete stage.dataset.offscreen;
      return cancelReset;
    }
    // A changed script, layout or motion preference starts a fresh scene.
    // Cleanup only releases resources; it never schedules another reset.
    reset();
    let ctrl: AbortController | null = null;
    let onScreen = false;
    let done = false;

    // Idle: a cursor waiting to start reads as a stuck one, so before its
    // first move it steps out of the shot. Once it has acted, resting to
    // watch the result is part of the story: only a long stillness fades it,
    // and never while it holds a press or rests on what it hovers.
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
          // Later loops know when it moves and handle it in beginLoop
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
      // A long opening wait: out now, back in just before the first move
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
      // A completed once scene cannot move again. Keep a hovered/pressed
      // cursor visible, or finish its existing idle delay with one timeout.
      // There is no reason to poll the held ending forever.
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
      // Each run gets its own act (act.ts), bound to its own signal, so a
      // canceled run can never pick up the next run's signal and keep going.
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
      // Every error is caught inside, so void loses nothing here
      const run = async () => {
        for (;;) {
          beginLoop();
          try {
            await script(act);
          } catch (error) {
            if (error instanceof StoppedError) return;
            // A real error in the script: report it once and stand the stage
            // down, so a later start() can run it again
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
        // Once holds its end state for good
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
      // Off screen its CSS animations pause too, so nothing runs out of view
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

  // After a commit with new scene state, the cursor's kind follows what is
  // under it now
  const seen = useRef(state);
  useLayoutEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (live.current.cursor && !still && !dragging.current) autoRef.current?.(pos.current);
  });

  // A still shows its poster; a script plays the scene state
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
