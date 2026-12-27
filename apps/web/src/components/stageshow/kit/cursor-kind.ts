import type { CursorKind } from "./cursor";
import type { Point } from "./measure";

const MARKED = "[data-cursor]";
const CONTROL = `${MARKED}, button, a[href], [role="button"], [role="menuitem"], [role="option"], [role="tab"]`;
const BROWSER_ROUNDING_PX = 4;
const LEAST_SEEN_OPACITY = 0.15;

function inWindow(root: HTMLElement, { x, y }: Point): Point {
  const box = root.getBoundingClientRect();
  const scale = box.width / root.offsetWidth || 1;
  return { x: box.left + x * scale, y: box.top + y * scale };
}

function boxHolds(el: Element, { x, y }: Point, slack = 0): boolean {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  return x >= left - slack && x <= right + slack && y >= top - slack && y <= bottom + slack;
}

export const marksCursors = (root: HTMLElement) => root.querySelector(MARKED) !== null;

const markedNear = (root: HTMLElement, at: Point) =>
  [...root.querySelectorAll(`${MARKED}, ${MARKED} *`)].some((el) =>
    boxHolds(el, at, BROWSER_ROUNDING_PX),
  );

function everyLayerAt(root: HTMLElement, at: Point): readonly Element[] {
  const passedThrough = [
    ...root.querySelectorAll<HTMLElement>(":not(.ss-cursor, .ss-cursor *)"),
  ].filter((el) => getComputedStyle(el).pointerEvents === "none");
  for (const el of passedThrough) el.dataset.hittable = "";
  const layers = document.elementsFromPoint(at.x, at.y);
  for (const el of passedThrough) delete el.dataset.hittable;
  return layers;
}

const isBareOverlay = (el: Element) =>
  getComputedStyle(el).pointerEvents === "none" && !el.closest(`${CONTROL}, [data-target]`);

function isSeen(root: HTMLElement, el: Element): boolean {
  let opacity = 1;
  for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.visibility === "hidden") return false;
    opacity *= Number(style.opacity);
  }
  return opacity > LEAST_SEEN_OPACITY;
}

const topmostAt = (root: HTMLElement, at: Point) =>
  everyLayerAt(root, at).find(
    (el) =>
      root.contains(el) &&
      !el.closest(".ss-cursor, .ss-keys") &&
      !isBareOverlay(el) &&
      isSeen(root, el),
  );

function controlAround(root: HTMLElement, el: Element): HTMLElement | null {
  const control = el.closest<HTMLElement>(CONTROL);
  return root.contains(control) ? control : null;
}

const innermostMarkedBoxAt = (root: HTMLElement, at: Point) =>
  [...root.querySelectorAll<HTMLElement>(MARKED)].findLast((el) => boxHolds(el, at));

export function kindAt(root: HTMLElement, point: Point): CursorKind {
  const at = inWindow(root, point);
  if (!markedNear(root, at)) return "pointer";
  const top = topmostAt(root, at);
  const deciding = top ? controlAround(root, top) : innermostMarkedBoxAt(root, at);
  return (deciding?.dataset.cursor as CursorKind | undefined) ?? "pointer";
}
