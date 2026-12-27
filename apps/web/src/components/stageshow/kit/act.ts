import { flushSync } from "react-dom";
import type { Dispatch, SetStateAction } from "react";
import type { CursorKind } from "./cursor";
import { capsOf } from "./keys";
import type { Keys } from "./keys";
import type { Layout } from "./looks";
import { EMPTY, nameOf, rectOf } from "./measure";
import type { Point, Rect, Target } from "./measure";
import { clamp, easeInOutCubic, hash, warn } from "./util";

type Patch<S> = Partial<S> | ((s: S) => Partial<S>);

const CURSOR_READ_MS = 80;
const HIT_SLACK = 4;

const isUpdater = <S>(patch: Patch<S>): patch is (s: S) => Partial<S> =>
  typeof patch === "function";

export interface Act<S> {
  set: (patch: Patch<S>) => Promise<void>;
  put: (patch: Patch<S>) => void;
  wait: (ms: number) => Promise<void>;
  rect: (name: string) => Rect;
  moveCursor: (
    to: Target,
    opts?: {
      duration?: number;
      path?: (progress: number, from: Point, to: Point) => Point;
      onMove?: (at: Point, from: Point, t: number) => void;
    },
  ) => Promise<void>;
  click: (to?: Target, opts?: { double?: boolean }) => Promise<void>;
  snap: (patch: Patch<S>, scope?: string) => Promise<void>;
  key: (combo: string) => Promise<void>;
  stagger: <T>(
    items: T[],
    fn: (item: T, i: number) => Promise<void> | void,
    gap?: number,
  ) => Promise<void>;
  mark: (name: string) => void;
  type: (key: keyof S, text: string, opts?: { interval?: number }) => Promise<void>;
  drag: (
    to: Target,
    onMove?: (at: Point, from: Point, t: number) => void,
    opts?: { duration?: number },
  ) => Promise<void>;
  readonly layout: Layout;
}

export type Script<S> = (act: Act<S>) => Promise<void>;

export class StoppedError extends Error {
  constructor(message = "The stage stopped this run") {
    super(message);
    this.name = "StoppedError";
  }
}

const settle = async (out: Promise<void>) => {
  try {
    await out;
  } catch (error) {
    if (!(error instanceof StoppedError)) console.error("[stageshow] script error", error);
  }
};
const watched = (out: Promise<void>) => {
  void settle(out);
  return out;
};

type Ref<T> = { current: T };

export interface ActEnv<S> {
  rootRef: { readonly current: HTMLDivElement | null };
  cursorRef: { readonly current: HTMLDivElement | null };
  pos: Ref<Point>;
  hovered: Ref<HTMLElement | null>;
  kindRef: Ref<CursorKind>;
  keysRef: Ref<Keys>;
  dragging: Ref<boolean>;
  autoUsed: Ref<boolean>;
  autoRef: Ref<((p: Point) => void) | null>;
  scaleRef: Ref<number>;
  speed: number;
  layout: Layout;
  resolve: (t: Target) => Point;
  place: (p: Point) => void;
  setState: Dispatch<SetStateAction<S>>;
  setKind: Dispatch<SetStateAction<CursorKind>>;
  setKeys: Dispatch<SetStateAction<Keys>>;
  setLastKeys: Dispatch<SetStateAction<Keys | null>>;
}

const CONTROL =
  '[data-cursor], button, a[href], [role="button"], [role="menuitem"], [role="option"], [role="tab"]';

const isNear = (el: Element, x: number, y: number) => {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  return (
    x >= left - HIT_SLACK &&
    x <= right + HIT_SLACK &&
    y >= top - HIT_SLACK &&
    y <= bottom + HIT_SLACK
  );
};

export function createAct<S>(signal: AbortSignal, env: ActEnv<S>): Act<S> {
  const {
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
    resolve: aim,
    place: placeAt,
    setState,
    setKind,
    setKeys,
    setLastKeys,
  } = env;
  const check = () => {
    if (signal.aborted) throw new StoppedError();
  };
  const pause = <T>(schedule: (done: () => void) => T, cancel: (id: T) => void) =>
    new Promise<void>((resolve, reject) => {
      check();
      const abort = () => {
        cancel(id);
        signal.removeEventListener("abort", abort);
        reject(new StoppedError());
      };
      const id = schedule(() => {
        signal.removeEventListener("abort", abort);
        if (signal.aborted) reject(new StoppedError());
        else resolve();
      });
      signal.addEventListener("abort", abort, { once: true });
    });
  const frame = () => pause((done) => requestAnimationFrame(done), cancelAnimationFrame);
  const wait = (ms: number) => pause((done) => setTimeout(done, ms / speed), clearTimeout);
  const own = (release: () => void) => {
    let live = true;
    const done = () => {
      if (!live) return;
      live = false;
      signal.removeEventListener("abort", done);
      release();
    };
    signal.addEventListener("abort", done, { once: true });
    return done;
  };
  const tween = async (ms: number, step: (t: number) => void) => {
    const start = performance.now();
    const dur = ms / speed;
    for (;;) {
      check();
      const t = Math.min(1, (performance.now() - start) / dur);
      step(t);
      if (t === 1) return;
      await frame();
    }
  };
  const chain = (el: HTMLElement | null) => {
    const out: HTMLElement[] = [];
    for (let n = el; n && n !== rootRef.current; n = n.parentElement)
      if ("target" in n.dataset) out.push(n);
    return out;
  };
  let moving = false;
  let lastRead = 0;
  const auto = (p: Point) => {
    const root = rootRef.current;
    if (!root) return;
    const now = performance.now();
    if (moving && now - lastRead < CURSOR_READ_MS) return;
    lastRead = now;
    const marked = root.querySelectorAll<HTMLElement>("[data-cursor]");
    if (!marked.length && !autoUsed.current) return;
    if (marked.length) autoUsed.current = true;
    const box = root.getBoundingClientRect();
    const s = box.width / root.offsetWidth || 1;
    const windowX = box.left + p.x * s;
    const windowY = box.top + p.y * s;
    // Only a marked element, or something in it, can give another kind, so
    // away from all their boxes the hit test below, which restyles part of
    // the stage twice, is skipped. A child counts too, since it can stick out
    // of the marked box. The slack is for the browser, which rounds a box to
    // whole pixels before the stage and the demo scale it up.
    const near = [...root.querySelectorAll("[data-cursor], [data-cursor] *")].some((n) =>
      isNear(n, windowX, windowY),
    );
    if (!near) {
      if (kindRef.current !== "pointer") setKind("pointer");
      return;
    }
    let next: CursorKind = "pointer";
    const off = [...root.querySelectorAll<HTMLElement>(":not(.ss-cursor, .ss-cursor *)")].filter(
      (el) => getComputedStyle(el).pointerEvents === "none",
    );
    for (const el of off) el.dataset.hit = "";
    const stack = document.elementsFromPoint(windowX, windowY);
    for (const el of off) delete el.dataset.hit;
    const top = stack.find((el) => {
      if (!root.contains(el) || el.closest(".ss-cursor, .ss-keys")) return false;
      if (getComputedStyle(el).pointerEvents === "none" && !el.closest(`${CONTROL}, [data-target]`))
        return false;
      let o = 1;
      for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.visibility === "hidden") return false;
        o *= Number(cs.opacity);
      }
      return o > 0.15;
    });
    if (top) {
      const n = top.closest<HTMLElement>(CONTROL);
      next =
        n && root.contains(n) && n.dataset.cursor ? (n.dataset.cursor as CursorKind) : "pointer";
      if (next !== kindRef.current) setKind(next);
      return;
    }
    marked.forEach((n) => {
      const r = n.getBoundingClientRect();
      const x = (r.left - box.left) / s;
      const y = (r.top - box.top) / s;
      if (p.x >= x && p.x <= x + r.width / s && p.y >= y && p.y <= y + r.height / s)
        next = n.dataset.cursor as CursorKind;
    });
    if (next !== kindRef.current) setKind(next);
  };
  autoRef.current = auto;
  if (!dragging.current) auto(pos.current);
  const hover = (el: HTMLElement | null) => {
    if (hovered.current === el) return;
    const next = chain(el);
    for (const n of chain(hovered.current)) if (!next.includes(n)) delete n.dataset.hover;
    for (const n of next) n.dataset.hover = "";
    hovered.current = el;
  };
  let keyId = keysRef.current.id;
  const targetEl = (t: Target) => {
    const name = nameOf(t);
    return name === null
      ? null
      : (rootRef.current?.querySelector<HTMLElement>(`[data-target="${name}"]`) ?? null);
  };

  const put = (patch: Patch<S>) => {
    if (!signal.aborted) setState((s) => ({ ...s, ...(isUpdater(patch) ? patch(s) : patch) }));
  };

  const set = async (patch: Patch<S>) => {
    check();
    put(patch);
    await frame();
    await frame();
    autoRef.current?.(pos.current);
    check();
  };

  const pauseFor = async (ms: number) => {
    check();
    await wait(ms);
  };

  const rect = (name: string) => {
    const root = rootRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-target="${name}"]`);
    if (!root || !el) {
      warn(`no element with data-target="${name}"`);
      return EMPTY;
    }
    return rectOf(root, el, scaleRef.current);
  };

  const moveCursor: Act<S>["moveCursor"] = async (to, opts) => {
    check();
    const from = { ...pos.current };
    const end = aim(to);
    const dist = Math.hypot(end.x - from.x, end.y - from.y);
    if (dist < 0.5) {
      hover(targetEl(to));
      return;
    }
    const dest = chain(targetEl(to));
    hover(chain(hovered.current).find((n) => dest.includes(n)) ?? null);
    const ms = opts?.duration ?? clamp(260 + dist * 0.9, 300, 650);
    const bow = Math.min(dist * 0.08, 24);
    const nx = -(end.y - from.y) / dist;
    const ny = (end.x - from.x) / dist;
    const onMove = opts?.onMove;
    moving = true;
    await tween(ms, (t) => {
      const e = easeInOutCubic(t);
      const lift = Math.sin(Math.PI * e) * bow;
      const p = opts?.path
        ? opts.path(e, from, end)
        : {
            x: from.x + (end.x - from.x) * e + nx * lift,
            y: from.y + (end.y - from.y) * e + ny * lift,
          };
      placeAt(p);
      if (t === 1) moving = false;
      auto(p);
      if (onMove) flushSync(() => onMove(p, from, t));
    });
    check();
    hover(targetEl(to));
  };

  const click: Act<S>["click"] = async (to, opts) => {
    check();
    if (to !== undefined) {
      await moveCursor(to);
      await wait(120);
    }
    check();
    const el = to === undefined ? hovered.current : targetEl(to);
    const cursorEl = cursorRef.current;
    const release = own(() => {
      delete cursorEl?.dataset.pressed;
      delete el?.dataset.pressed;
    });
    try {
      for (let i = 0; i < (opts?.double ? 2 : 1); i++) {
        if (i) await wait(70);
        check();
        if (cursorEl) cursorEl.dataset.pressed = "true";
        if (el) el.dataset.pressed = "";
        await wait(opts?.double ? 80 : 100);
        check();
        delete cursorEl?.dataset.pressed;
        delete el?.dataset.pressed;
      }
    } finally {
      release();
    }
  };

  const snap = async (patch: Patch<S>, scope?: string) => {
    check();
    const el = scope
      ? rootRef.current?.querySelector<HTMLElement>(`[data-target="${scope}"]`)
      : rootRef.current;
    if (el) el.dataset.instant = "";
    const release = own(() => delete el?.dataset.instant);
    try {
      put(patch);
      await frame();
      await frame();
      check();
    } finally {
      release();
    }
  };

  const key = async (combo: string) => {
    check();
    const caps = capsOf(combo);
    const id = ++keyId;
    const k = keysRef.current;
    setLastKeys(k.caps.length ? { ...k, show: false, down: false } : null);
    setKeys({ id, caps, show: false, down: false });
    await frame();
    await frame();
    check();
    setKeys({ id, caps, show: true, down: false });
    await wait(180);
    check();
    setKeys({ id, caps, show: true, down: true });
    await wait(140);
    check();
    setKeys({ id, caps, show: true, down: false });
    const fade = async () => {
      try {
        await wait(600);
      } catch (error) {
        if (!(error instanceof StoppedError)) console.error("[stageshow] script error", error);
        return;
      }
      if (keyId === id && !signal.aborted) setKeys({ id, caps, show: false, down: false });
    };
    void fade();
  };

  const stagger = async <T>(
    items: T[],
    fn: (item: T, i: number) => Promise<void> | void,
    gap = 60,
  ) => {
    await Promise.all(
      items.map(async (item, i) => {
        if (i) await wait(gap * i);
        check();
        await fn(item, i);
      }),
    );
  };

  const mark = (name: string) => {
    if (!signal.aborted && rootRef.current) rootRef.current.dataset.mark = name;
  };

  const type = async (field: keyof S, text: string, opts?: { interval?: number }) => {
    const interval = opts?.interval ?? 35;
    for (let i = 0; i <= text.length; i++) {
      check();
      setState((s) => ({ ...s, [field]: text.slice(0, i) }));
      await wait(interval * (0.7 + 0.6 * hash(i)));
    }
  };

  const drag: Act<S>["drag"] = async (to, onMove, opts) => {
    check();
    const from = { ...pos.current };
    const end = aim(to);
    const dist = Math.hypot(end.x - from.x, end.y - from.y);
    hover(null);
    const before = kindRef.current;
    dragging.current = true;
    const cursorEl = cursorRef.current;
    const release = own(() => {
      dragging.current = false;
      delete cursorEl?.dataset.pressed;
    });
    try {
      if (cursorEl) cursorEl.dataset.pressed = "true";
      await wait(60);
      check();
      setKind("grab");
      await wait(70);
      check();
      delete cursorEl?.dataset.pressed;
      const bow = Math.min(dist * 0.06, 18);
      const nx = dist ? -(end.y - from.y) / dist : 0;
      const ny = dist ? (end.x - from.x) / dist : 0;
      await tween(opts?.duration ?? clamp(360 + dist * 1.1, 450, 900), (t) => {
        const e = easeInOutCubic(t);
        const lift = Math.sin(Math.PI * e) * bow;
        const at = {
          x: from.x + (end.x - from.x) * e + nx * lift,
          y: from.y + (end.y - from.y) * e + ny * lift,
        };
        flushSync(() => onMove?.(at, from, t));
        placeAt(at);
      });
      check();
      setKind(before === "grab" ? "pointer" : before);
    } finally {
      release();
    }
    autoRef.current?.(end);
  };

  return {
    layout,
    set: (patch) => watched(set(patch)),
    put,
    wait: (ms) => watched(pauseFor(ms)),
    rect,
    moveCursor: (to, opts) => watched(moveCursor(to, opts)),
    click: (to, opts) => watched(click(to, opts)),
    snap: (patch, scope) => watched(snap(patch, scope)),
    key: (combo) => watched(key(combo)),
    stagger: (items, fn, gap) => watched(stagger(items, fn, gap)),
    mark,
    type: (field, text, opts) => watched(type(field, text, opts)),
    drag: (to, onMove, opts) => watched(drag(to, onMove, opts)),
  };
}

export function checkSeam<S extends object>(end: S, initial: S, at: Point, rest: Point | null) {
  const ends = new Map(Object.entries(end));
  const changed = Object.entries(initial)
    .filter(([field, value]) => JSON.stringify(ends.get(field)) !== JSON.stringify(value))
    .map(([field]) => field);
  if (changed.length)
    warn(
      `loop seam: state still differs from initial at the end of the script (${changed.join(", ")})`,
    );
  if (rest && Math.hypot(at.x - rest.x, at.y - rest.y) > 1)
    warn("loop seam: cursor does not end where it starts");
}
