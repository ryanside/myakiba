import { ADD_EVENT } from "../backdrop";
import type { AddDetail, BackdropPlace } from "../backdrop";
import { makeClosingScene } from "./closing-scene";
import { makeHeroScene } from "./hero-scene";
import { makePainter } from "./painter";
import type { Painter, Theme } from "./painter";
import { STEP } from "./physics";
import { PIXEL } from "./scene";
import type { Box, Layout, Scene } from "./scene";

const LONGEST_FRAME = 1 / 20;

const themeNow = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

/** An element's place in its section as laid out, whatever its entrance is doing to it. */
function laidOut(element: HTMLElement, section: HTMLElement): Box {
  let left = 0;
  let top = 0;
  for (let at: Element | null = element; at instanceof HTMLElement && at !== section;) {
    left += at.offsetLeft;
    top += at.offsetTop;
    at = at.offsetParent;
  }
  const right = left + element.offsetWidth;
  const bottom = top + element.offsetHeight;
  return {
    left: left / PIXEL,
    top: top / PIXEL,
    right: right / PIXEL,
    bottom: bottom / PIXEL,
  };
}

const WORDS =
  "[data-copy] > span, h1, h1 + p, h2, a[href='/signup'], a[href='/signup'] ~ *" as const;

function readLayout(section: HTMLElement): Layout {
  const home = section.getBoundingClientRect();
  const frame = section.querySelector<HTMLElement>("[data-hero-window]")?.parentElement;
  const words = [...section.querySelectorAll<HTMLElement>(WORDS)]
    .filter((element) => !frame?.contains(element))
    .flatMap((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const isLink = element.tagName === "A";
      return isLink ? [element.getBoundingClientRect()] : [...range.getClientRects()];
    })
    .map((rect) => ({
      left: (rect.left - home.left) / PIXEL,
      top: (rect.top - home.top) / PIXEL,
      right: (rect.right - home.left) / PIXEL,
      bottom: (rect.bottom - home.top) / PIXEL,
    }));
  return {
    width: Math.ceil(section.clientWidth / PIXEL),
    height: Math.floor(section.clientHeight / PIXEL),
    frame: frame ? laidOut(frame, section) : null,
    words,
  };
}

function makeScene(place: BackdropPlace, layout: Layout): Scene | null {
  if (place === "closing") return makeClosingScene(layout);
  return layout.frame ? makeHeroScene(layout, layout.frame) : null;
}

const isAdd = (event: Event): event is CustomEvent<AddDetail> => event instanceof CustomEvent;

/** Runs the capsules behind one section until the returned function is called. */
export function runStage(
  canvas: HTMLCanvasElement,
  section: HTMLElement,
  place: BackdropPlace,
  still: boolean,
): () => void {
  let scene: Scene | null = null;
  let painter: Painter | null = null;
  let width = 0;
  let frame = 0;
  let last = 0;
  let owed = 0;
  let near = false;
  let onScreen = false;
  let greeted = false;
  let mouse: { readonly x: number; readonly y: number } | null = null;

  const paint = () => {
    if (scene) painter?.paint(scene);
  };

  const run = (now: number) => {
    frame = 0;
    if (!scene || !onScreen) return;
    owed += Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
    last = now;
    if (owed >= STEP) {
      for (; owed >= STEP; owed -= STEP) scene.step();
      paint();
    }
    if (scene.busy()) frame = requestAnimationFrame(run);
  };

  const start = () => {
    if (still || !onScreen || frame !== 0) return;
    last = performance.now();
    frame = requestAnimationFrame(run);
  };

  const relayout = () => {
    if (!near) return;
    const layout = readLayout(section);
    if (layout.width === 0) return;
    if (scene && layout.width === width) scene.fit(layout);
    else scene = makeScene(place, layout);
    width = layout.width;
    canvas.width = layout.width;
    canvas.height = layout.height;
    canvas.style.width = `${layout.width * PIXEL}px`;
    canvas.style.height = `${layout.height * PIXEL}px`;
    painter = makePainter(canvas, themeNow());
    paint();
    start();
  };

  const point = () => {
    if (!scene?.point || still || !onScreen) return;
    const home = canvas.getBoundingClientRect();
    const inside = mouse && mouse.y > home.top && mouse.y < home.bottom;
    const at = {
      x: ((mouse?.x ?? 0) - home.left) / PIXEL,
      y: ((mouse?.y ?? 0) - home.top) / PIXEL,
    };
    scene.point(inside ? at : null);
    start();
  };

  const onMove = (event: PointerEvent) => {
    mouse = { x: event.clientX, y: event.clientY };
    point();
  };
  const onLift = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.type !== "pointerleave") return;
    mouse = null;
    point();
  };
  const onScroll = () => {
    if (mouse) point();
  };
  const onAdd = (event: Event) => {
    if (still || !onScreen || !isAdd(event)) return;
    scene?.add?.(event.detail.figures.length);
    start();
  };

  const seen = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry?.isIntersecting ?? false;
      if (!onScreen) return;
      if (!greeted && !still && scene) {
        greeted = true;
        scene.greet?.();
      }
      start();
    },
    { rootMargin: place === "closing" ? "0px 0px -35% 0px" : "0px" },
  );
  /** The heap takes a moment to settle, so it is built a screen ahead, not as the page loads. */
  const approaching = new IntersectionObserver(
    ([entry]) => {
      if (near || !entry?.isIntersecting) return;
      near = true;
      approaching.disconnect();
      relayout();
    },
    { rootMargin: "100% 0px" },
  );
  const resized = new ResizeObserver(relayout);
  const themed = new MutationObserver(() => {
    painter = makePainter(canvas, themeNow());
    paint();
  });

  approaching.observe(section);
  resized.observe(section);
  seen.observe(section);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const listening = new AbortController();
  const { signal } = listening;
  if (place === "hero") window.addEventListener(ADD_EVENT, onAdd, { signal });
  if (place === "closing") {
    window.addEventListener("pointermove", onMove, { signal, passive: true });
    window.addEventListener("pointerdown", onMove, { signal, passive: true });
    window.addEventListener("pointerup", onLift, { signal, passive: true });
    window.addEventListener("pointercancel", onLift, { signal, passive: true });
    document.documentElement.addEventListener("pointerleave", onLift, { signal });
    window.addEventListener("scroll", onScroll, { signal, passive: true });
  }

  return () => {
    cancelAnimationFrame(frame);
    listening.abort();
    approaching.disconnect();
    seen.disconnect();
    resized.disconnect();
    themed.disconnect();
  };
}
