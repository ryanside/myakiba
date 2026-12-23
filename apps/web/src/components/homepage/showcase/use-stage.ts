import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { useMotionPreference } from "@/hooks/use-appearance";
import { reportDefect } from "@/lib/as-panic";

/** A picture that is drawn on a canvas, frame by frame. */
export type Stage = {
  still: boolean;
  readonly setDark: (dark: boolean) => void;
  readonly resize: (width: number, height: number, ratio: number) => void;
  readonly point: (x: number, y: number) => void;
  readonly frame: (seconds: number, moment: number) => void;
  readonly dispose: () => void;
};

/** Text on the items is drawn on a canvas, which does not wait for the page's font. */
export async function fontReady(weight: number): Promise<void> {
  await document.fonts.load(`${weight} 40px "Inter Variable"`);
}

export async function loadModels() {
  const { loadCast } = await import("./items/cast");
  return loadCast();
}

const drawn = Promise.withResolvers<true>();

/** Settles once the page has its first picture in 3D. */
export const firstDrawn = drawn.promise;

/** How far ahead of the reader a stage starts, and how long the first screen has to itself. */
const AHEAD = "1200px";
const SETTLE_MS = 2500;

/** Runs a stage while its canvas is on screen, and holds it still when motion is reduced. */
export function useStage<S extends Stage>(
  open: (canvas: HTMLCanvasElement) => Promise<S>,
  before: (stage: S) => void,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<S>(null);
  const { resolvedTheme } = useTheme();
  const { reduce } = useMotionPreference();
  const dark = resolvedTheme !== "light";
  const latest = useRef({ dark, reduce, before });

  useEffect(() => {
    latest.current = { dark, reduce, before };
    const stage = stageRef.current;
    if (!stage) return;
    stage.setDark(dark);
    stage.still = reduce;
  }, [dark, reduce, before]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let live = true;
    let handle = 0;
    let last = 0;
    let moment = 0;
    let stage: S | undefined;

    const tick = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      moment += seconds;
      if (stage) {
        latest.current.before(stage);
        stage.frame(seconds, latest.current.reduce ? 9 : moment);
        canvas.dataset.drawn = "";
        drawn.resolve(true);
      }
      handle = requestAnimationFrame(tick);
    };
    const stop = () => cancelAnimationFrame(handle);
    const fit = () => {
      const { clientWidth, clientHeight } = canvas;
      if (!stage || clientWidth === 0 || clientHeight === 0) return;
      stage.resize(clientWidth, clientHeight, 2);
      // A new size empties the canvas, and this frame's turn to draw has passed.
      if (canvas.dataset.drawn !== undefined) stage.frame(0, latest.current.reduce ? 9 : moment);
    };
    const point = (event: PointerEvent) =>
      stage?.point(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2,
      );
    const sizes = new ResizeObserver(fit);
    const sight = new IntersectionObserver((entries) => {
      stop();
      if (entries.at(-1)?.isIntersecting !== true) return;
      last = performance.now();
      handle = requestAnimationFrame(tick);
    });

    const start = async () => {
      try {
        const [opened] = await Promise.all([open(canvas), fontReady(700)]);
        if (!live) {
          opened.dispose();
          return;
        }
        stage = opened;
        stageRef.current = opened;
        opened.setDark(latest.current.dark);
        opened.still = latest.current.reduce;
        fit();
        sizes.observe(canvas);
        sight.observe(canvas);
      } catch (error) {
        canvas.dataset.failed = "";
        reportDefect(error);
      }
    };
    let started = false;
    const begin = () => {
      if (started || canvas.clientWidth === 0) return;
      started = true;
      nearing.disconnect();
      void start();
    };
    const nearing = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting === true) begin();
      },
      { rootMargin: AHEAD },
    );
    nearing.observe(canvas);
    const settled = window.setTimeout(begin, SETTLE_MS);
    window.addEventListener("pointermove", point, { passive: true });
    return () => {
      live = false;
      stop();
      nearing.disconnect();
      window.clearTimeout(settled);
      sizes.disconnect();
      sight.disconnect();
      window.removeEventListener("pointermove", point);
      stageRef.current = null;
      stage?.dispose();
    };
  }, [open]);

  return { canvasRef, stageRef };
}
