import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { useMotionPreference } from "@/hooks/use-appearance";
import { reportDefect } from "@/lib/as-panic";

export type Stage = {
  still: boolean;
  readonly onlySways: boolean;
  readonly setDark: (dark: boolean) => void;
  readonly resize: (width: number, height: number, ratio: number) => void;
  readonly point: (x: number, y: number) => void;
  readonly frame: (seconds: number, moment: number) => void;
  readonly sleep: () => Promise<void>;
  readonly wake: () => Promise<void>;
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

const AHEAD = "1200px";
const SETTLE_MS = 2500;
const SLEEP_MS = 1500;
const SWAY_FPS = 30;
const EARLY_FRAME_MS = 4;
const SWAY_MS = 1000 / SWAY_FPS - EARLY_FRAME_MS;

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
    let near = false;
    let awake = false;
    let turning = false;
    let seen = false;
    let bedtime = 0;
    let stirred = false;

    const draw = (seconds: number) => {
      if (!stage) return;
      latest.current.before(stage);
      stage.frame(seconds, latest.current.reduce ? 9 : moment);
      canvas.dataset.drawn = "";
    };
    const tick = (now: number) => {
      handle = requestAnimationFrame(tick);
      if (!stirred && stage?.onlySways === true && now - last < SWAY_MS) return;
      stirred = false;
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      moment += seconds;
      draw(seconds);
    };
    const stop = () => cancelAnimationFrame(handle);
    const run = () => {
      stop();
      if (!seen || !awake) return;
      last = performance.now();
      handle = requestAnimationFrame(tick);
    };
    const fit = () => {
      const { clientWidth, clientHeight } = canvas;
      if (!stage || !awake || clientWidth === 0 || clientHeight === 0) return;
      stage.resize(clientWidth, clientHeight, 2);
      // A new size empties the canvas, and this frame's turn to draw has passed.
      if (canvas.dataset.drawn !== undefined) stage.frame(0, latest.current.reduce ? 9 : moment);
    };
    const stir = () => {
      stirred = true;
    };
    const point = (event: PointerEvent) => {
      stir();
      stage?.point(
        (event.clientX / window.innerWidth) * 2 - 1,
        1 - (event.clientY / window.innerHeight) * 2,
      );
    };
    const sizes = new ResizeObserver(fit);
    const sight = new IntersectionObserver((entries) => {
      seen = entries.at(-1)?.isIntersecting === true;
      run();
    });
    const turn = async () => {
      if (!stage || turning) return;
      turning = true;
      try {
        while (near !== awake) {
          if (near) {
            await stage.wake();
            if (!live) {
              // What it made since the page let it go.
              stage.dispose();
              return;
            }
            awake = true;
            fit();
            draw(0);
          } else {
            awake = false;
            stop();
            delete canvas.dataset.drawn;
            await stage.sleep();
            if (!live) return;
          }
        }
        run();
      } catch (error) {
        canvas.dataset.failed = "";
        reportDefect(error);
      }
      turning = false;
    };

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
        awake = true;
        fit();
        sizes.observe(canvas);
        sight.observe(canvas);
        await turn();
      } catch (error) {
        canvas.dataset.failed = "";
        reportDefect(error);
      }
    };
    let started = false;
    const begin = () => {
      if (started || canvas.clientWidth === 0) return;
      started = true;
      void start();
    };
    const nearing = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(bedtime);
        if (entries.at(-1)?.isIntersecting === true) {
          near = true;
          begin();
          void turn();
        } else {
          bedtime = window.setTimeout(() => {
            near = false;
            void turn();
          }, SLEEP_MS);
        }
      },
      { rootMargin: AHEAD },
    );
    nearing.observe(canvas);
    const fetchAhead = async () => {
      try {
        await loadModels();
      } catch (error) {
        reportDefect(error);
      }
    };
    const settled = window.setTimeout(fetchAhead, SETTLE_MS);
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("scroll", stir, { passive: true });
    return () => {
      live = false;
      stop();
      nearing.disconnect();
      window.clearTimeout(settled);
      window.clearTimeout(bedtime);
      sizes.disconnect();
      sight.disconnect();
      window.removeEventListener("pointermove", point);
      window.removeEventListener("scroll", stir);
      stageRef.current = null;
      stage?.dispose();
    };
  }, [open]);

  return { canvasRef, stageRef };
}
