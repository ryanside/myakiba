import { makeClosingScene } from "./closing-scene";
import { connectHeap } from "./heap";
import type { Delivery } from "./heap";
import { makePainter } from "./painter";
import type { Painter } from "./painter";
import { themeNow } from "./palette";
import { STEP } from "./physics";
import { PIXEL } from "./scene";
import { makeShelfScene } from "./shelf-scene";
import type { Box, Layout, Scene } from "./scene";
import type { Look } from "./sprite";

/** Standing on a section's windows, or heaped up under the closing words. */
export type CapsulesPlace = "section" | "closing";

/** The capsules that the machine has dropped so far on this page. */
export type Won = () => readonly Look[];

const LONGEST_FRAME = 1 / 20;

/** What becomes of a capsule when there is no heap to see it land on. */
export const ARRIVED: Delivery = { stage: () => "open", spot: () => null };

const WORDS = "h2, h2 + p, a[href='/signup'], a[href='/signup'] ~ *";

function readLayout(section: HTMLElement): Layout {
  const home = section.getBoundingClientRect();
  const place = (rect: DOMRect): Box => ({
    left: (rect.left - home.left) / PIXEL,
    top: (rect.top - home.top) / PIXEL,
    right: (rect.right - home.left) / PIXEL,
    bottom: (rect.bottom - home.top) / PIXEL,
  });
  const words = [...section.querySelectorAll<HTMLElement>(WORDS)].flatMap((element) => {
    if (element.tagName === "A") return [element.getBoundingClientRect()];
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()];
  });
  const hatch = document.querySelector("[data-hatch]")?.getBoundingClientRect();
  const boxes = (selector: string) =>
    [...section.querySelectorAll(selector)]
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0)
      .map(place);
  return {
    width: Math.ceil(section.clientWidth / PIXEL),
    height: Math.floor(section.clientHeight / PIXEL),
    shelves: boxes("[data-shelf]"),
    captions: boxes("[data-shelf] ~ figcaption"),
    words: words.map(place),
    hatch: hatch ? (hatch.left + hatch.right - home.left * 2) / 2 / PIXEL : null,
  };
}

/** Runs the capsules behind one section until the returned function is called. */
export function runStage(
  canvas: HTMLCanvasElement,
  section: HTMLElement,
  place: CapsulesPlace,
  still: boolean,
  won: Won,
): () => void {
  let scene: Scene | null = null;
  let painter: Painter | null = null;
  let frame = 0;
  let last = 0;
  let owed = 0;
  let near = false;
  let onScreen = false;
  let delivery: { readonly look: Look; readonly at: Delivery } | null = null;
  let wasMoving = false;
  let mouse: { readonly x: number; readonly y: number } | null = null;

  const paint = () => {
    if (scene) painter?.paint(scene);
  };

  /** A capsule that has left the machine lands, whether or not someone is watching. */
  const isExpecting = () => delivery !== null && delivery.at.stage() !== "open";

  const run = (now: number) => {
    frame = 0;
    if (!scene || !(onScreen || isExpecting())) return;
    owed += Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
    last = now;
    if (owed >= STEP) {
      let moved = false;
      for (; owed >= STEP; owed -= STEP) {
        scene.step();
        moved ||= scene.prizes?.busy() || scene.balls.some((ball) => !ball.asleep);
      }
      if (moved || wasMoving) paint();
      wasMoving = moved;
    }
    if (scene.busy()) frame = requestAnimationFrame(run);
  };

  const start = () => {
    if (still || !(onScreen || isExpecting()) || frame !== 0) return;
    last = performance.now();
    frame = requestAnimationFrame(run);
  };

  const relayout = () => {
    if (!near) return;
    const layout = readLayout(section);
    if (layout.width === 0) return;
    if (!scene?.fit(layout)) {
      const coming = delivery && isExpecting() ? [delivery.look] : [];
      delivery = null;
      const heaped = () => makeClosingScene(layout, [...new Set([...won(), ...coming])]);
      scene = place === "closing" ? heaped() : makeShelfScene(layout);
    }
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

  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    if (onScreen) start();
  });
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

  const disconnect =
    place === "closing"
      ? connectHeap({
          receive(look, { x, y, angle }) {
            const inner = scene;
            const home = canvas.getBoundingClientRect();
            const from = { x: x - home.left / PIXEL, y: y - home.top / PIXEL, angle };
            const at = inner?.heap?.receive(look, from);
            if (!at) return ARRIVED;
            delivery = { look, at };
            start();
            return {
              // A new scene shows the capsule open from the start.
              stage: () => (scene === inner ? at.stage() : "open"),
              spot() {
                const spot = scene === inner ? at.spot() : null;
                const { left, top } = canvas.getBoundingClientRect();
                return spot && { ...spot, x: spot.x + left / PIXEL, y: spot.y + top / PIXEL };
              },
            };
          },
          place(look) {
            scene?.heap?.place(look);
            painter = makePainter(canvas, themeNow());
            paint();
          },
        })
      : null;

  approaching.observe(section);
  resized.observe(section);
  seen.observe(section);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const listening = new AbortController();
  const { signal } = listening;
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
    disconnect?.();
    approaching.disconnect();
    seen.disconnect();
    resized.disconnect();
    themed.disconnect();
  };
}
