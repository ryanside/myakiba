import { useEffect, useSyncExternalStore } from "react";
import type { RefObject } from "react";

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const isDark = () => document.documentElement.classList.contains("dark");

export const useDark = () => useSyncExternalStore(subscribeToTheme, isDark);

/** Calls `frame` with the seconds since the last one, only while `ref` is on a visible screen. */
export function useFrames(
  ref: RefObject<HTMLElement | null>,
  still: boolean,
  frame: (seconds: number) => void,
) {
  useEffect(() => {
    const element = ref.current;
    if (!element || still) return;
    let request = 0;
    let last = 0;
    let onScreen = false;
    const tick = (now: number) => {
      frame(Math.min((now - last) / 1000, 0.05));
      last = now;
      request = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(request);
      if (!onScreen || document.hidden) return;
      last = performance.now();
      request = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      onScreen = entry?.isIntersecting ?? false;
      update();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [ref, still, frame]);
}

/** Calls `measure` now and each time `ref` changes size. */
export function useMeasured(ref: RefObject<HTMLElement | null>, measure: () => void) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, measure]);
}

/** Moves an element to a whole screen pixel, so its drawn pixels stay sharp. */
export function slideTo(element: HTMLElement, x: number) {
  const ratio = window.devicePixelRatio || 1;
  element.style.transform = `translate3d(${Math.round(x * ratio) / ratio}px,0,0)`;
}
