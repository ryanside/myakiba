import { MotionGlobalConfig } from "motion/react";

type EaseToken = "--ease-out" | "--ease-in-out";

/**
 * A motion curve from index.css, as the Web Animations API takes it, which can't resolve `var()`.
 * Without the stylesheet there is no curve, and the animation keeps its default.
 */
export function easing(token: EaseToken): string | undefined {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || undefined;
}

export function motionEase(token: EaseToken) {
  const points = /^cubic-bezier\(([^,]+),([^,]+),([^,]+),([^)]+)\)$/.exec(easing(token) ?? "");
  return points
    ? ([Number(points[1]), Number(points[2]), Number(points[3]), Number(points[4])] as const)
    : undefined;
}

const KEY_CAUSES_CHANGE_WITHIN_MS = 500;

let lastKeyAt = Number.NEGATIVE_INFINITY;
window.addEventListener(
  "keydown",
  () => {
    lastKeyAt = performance.now();
  },
  { capture: true, passive: true },
);

export const keyJustPressed = () => performance.now() - lastKeyAt < KEY_CAUSES_CHANGE_WITHIN_MS;

export const motionOff = () => MotionGlobalConfig.skipAnimations || keyJustPressed();
