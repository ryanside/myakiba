import { useRef } from "react";
import type { RefObject } from "react";
import type { Point } from "./measure";

const IDLE_MS = 4000;
const LEAD_MS = 1200;
const REVEAL_BEFORE_MS = 400;
const CHECK_MS = 150;
const LEAST_MOVE_PX = 0.5;

type ElementRef = RefObject<HTMLElement | null>;

function cursorIdle(stageRef: ElementRef, cursorRef: ElementRef) {
  let at: Point = { x: 0, y: 0 };
  let lastActiveAt = 0;
  let loopStartedAt: number | null = null;
  let movedThisLoop = false;
  let leadOfFirstLoop: number | null = null;
  let checking = 0;
  let changing = 0;

  const hide = (cursor: HTMLElement) => {
    cursor.dataset.idle = "";
  };
  const show = (cursor: HTMLElement | null) => {
    delete cursor?.dataset.idle;
  };
  const isHolding = (cursor: HTMLElement) =>
    "pressed" in cursor.dataset || !!stageRef.current?.querySelector("[data-hover]");
  const clearTimers = () => {
    window.clearInterval(checking);
    window.clearTimeout(changing);
  };

  const check = () => {
    const cursor = cursorRef.current;
    if (!cursor) return;
    const now = performance.now();
    if (!movedThisLoop) {
      if (leadOfFirstLoop === null && now - lastActiveAt > LEAD_MS) hide(cursor);
      return;
    }
    if (isHolding(cursor)) lastActiveAt = now;
    else if (now - lastActiveAt > IDLE_MS) hide(cursor);
  };

  return {
    isPlaying: () => loopStartedAt !== null,
    moved: (to: Point) => {
      const now = performance.now();
      if (
        loopStartedAt !== null &&
        !movedThisLoop &&
        Math.hypot(to.x - at.x, to.y - at.y) > LEAST_MOVE_PX
      ) {
        movedThisLoop = true;
        leadOfFirstLoop ??= now - loopStartedAt;
      }
      at = to;
      lastActiveAt = now;
      show(cursorRef.current);
    },
    watch: () => {
      window.clearInterval(checking);
      if (!cursorRef.current) return;
      lastActiveAt = performance.now();
      checking = window.setInterval(check, CHECK_MS);
    },
    beginLoop: () => {
      loopStartedAt = performance.now();
      movedThisLoop = false;
      window.clearTimeout(changing);
      const cursor = cursorRef.current;
      if (!cursor || leadOfFirstLoop === null || leadOfFirstLoop <= LEAD_MS) return;
      hide(cursor);
      changing = window.setTimeout(() => show(cursor), leadOfFirstLoop - REVEAL_BEFORE_MS);
    },
    unwatch: () => {
      clearTimers();
      loopStartedAt = null;
      show(cursorRef.current);
    },
    finish: () => {
      clearTimers();
      const cursor = cursorRef.current;
      if (!cursor || "idle" in cursor.dataset || isHolding(cursor)) return;
      const wait = (movedThisLoop ? IDLE_MS : LEAD_MS) - (performance.now() - lastActiveAt);
      changing = window.setTimeout(
        () => {
          if (!isHolding(cursor)) hide(cursor);
        },
        Math.max(0, wait),
      );
    },
  };
}

export function useCursorIdle(stageRef: ElementRef, cursorRef: ElementRef) {
  const idle = useRef<ReturnType<typeof cursorIdle>>(null);
  return (idle.current ??= cursorIdle(stageRef, cursorRef));
}
