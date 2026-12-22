import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "../backdrop";
import type { AddDetail } from "../backdrop";
import { drawBridge } from "./bridge";
import type { Span } from "./bridge";
import { TRAIN_HEIGHT, WIRE } from "./car";
import { TRAIN_LENGTH, Train } from "./consist";
import type { Heading } from "./consist";
import { itemColor } from "./item-color";
import { paletteFor } from "./palette";
import { sized } from "./pixels";
import { slideTo, useDark, useFrames, useMeasured } from "./stage";

const SLOW = 78;
const FAST = 210;
const PAUSE = 2.5;
/** The clear page between the buttons and the wires. */
const CLEAR = 10;
const FLICKER = [0, 90, 170] as const;

type Run = {
  train: Train;
  heading: Heading;
  /** How far the nose has come from the page's edge. */
  travelled: number;
  wait: number;
};

const nextRun = (number: number, dark: boolean): Run => {
  const heading: Heading = number % 2 === 0 ? "left" : "right";
  return {
    heading,
    train: new Train(number * 97 + 7, heading, paletteFor(dark)),
    travelled: 0,
    wait: PAUSE,
  };
};

function placeOf({ heading, travelled }: Run, width: number): number {
  return heading === "left" ? width - travelled : travelled - TRAIN_LENGTH;
}

/** Slows down as it comes over the street and picks up again as it leaves. A narrow page gets a
    slower train, so a lit window stays in sight. */
function speedAt(travelled: number, width: number): number {
  const middle = travelled / (TRAIN_LENGTH + width) - 0.5;
  const pace = Math.min(1, Math.max(0.5, width / 1100));
  return pace * (SLOW + (FAST - SLOW) * Math.min(1, 4 * middle * middle));
}

function measureSpan(root: HTMLElement): Span {
  const host = root.getBoundingClientRect();
  const section = root.closest("section");
  const frame = section?.querySelector("[data-hero-window]")?.parentElement;
  const view = frame?.getBoundingClientRect();
  const buttons = [...(section?.querySelectorAll("a, button") ?? [])]
    .filter((button) => !frame?.contains(button))
    .map((button) => button.getBoundingClientRect());
  const bottom = Math.max(0, ...buttons.map((rect) => rect.bottom - host.top));
  const top = (view?.top ?? host.top + 390) - host.top;
  return {
    width: host.width,
    ground: Math.ceil(host.height),
    rail: Math.round(Math.max(top - 3, bottom + CLEAR + WIRE + 3)),
    window: [(view?.left ?? 0) - host.left, (view?.right ?? host.width) - host.left],
    keepClear: [
      Math.min(...buttons.map((rect) => rect.left - host.left), host.width / 2),
      Math.max(...buttons.map((rect) => rect.right - host.left), host.width / 2),
    ],
  };
}

export function CrossingLine() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const bridgeRef = useRef<HTMLCanvasElement>(null);
  const trainRef = useRef<HTMLCanvasElement>(null);
  const runRef = useRef<Run | null>(null);
  const passRef = useRef(0);
  const widthRef = useRef(0);
  const waitingRef = useRef<string[]>([]);

  const place = useCallback(() => {
    if (runRef.current && trainRef.current) {
      slideTo(trainRef.current, placeOf(runRef.current, widthRef.current));
    }
  }, []);

  const measure = useCallback(() => {
    const [root, bridge, train] = [rootRef.current, bridgeRef.current, trainRef.current];
    if (!root || !bridge || !train) return;
    const span = measureSpan(root);
    const palette = paletteFor(dark);
    widthRef.current = span.width;
    drawBridge(sized(bridge, span.width, span.ground), palette, span);
    if (!runRef.current) {
      runRef.current = { ...nextRun(0, dark), travelled: span.width * 0.74, wait: 0 };
    }
    runRef.current.train.paint(sized(train, TRAIN_LENGTH, TRAIN_HEIGHT), palette);
    train.style.top = `${span.rail - TRAIN_HEIGHT}px`;
    place();
  }, [dark, place]);

  const lightWindows = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    const x = placeOf(run, widthRef.current);
    const target = widthRef.current * (run.heading === "left" ? 0.62 : 0.38);
    const free = run.train.panes
      .filter((pane) => pane.w > 20 && !run.train.isLit(pane))
      .map((pane) => ({ pane, at: x + pane.x + pane.w / 2 }))
      .filter(({ at }) => at > 30 && at < widthRef.current - 30)
      .toSorted((a, b) => Math.abs(a.at - target) - Math.abs(b.at - target));
    for (const { pane } of free) {
      const color = waitingRef.current.shift();
      if (!color) return;
      for (const [i, delay] of FLICKER.entries()) {
        window.setTimeout(() => run.train.light(pane, i === 1 ? undefined : color), delay);
      }
    }
  }, []);

  const frame = useCallback(
    (seconds: number) => {
      const run = runRef.current;
      if (!run) return;
      if (run.wait > 0) {
        run.wait -= seconds;
        return;
      }
      run.travelled += speedAt(run.travelled, widthRef.current) * seconds;
      if (run.travelled > widthRef.current + TRAIN_LENGTH) {
        passRef.current += 1;
        runRef.current = nextRun(passRef.current, dark);
        const pen = trainRef.current?.getContext("2d");
        if (pen) runRef.current.train.paint(pen, paletteFor(dark));
      }
      place();
      if (waitingRef.current.length > 0) lightWindows();
    },
    [dark, lightWindows, place],
  );

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  useEffect(() => {
    const add = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const { figures } = event.detail as AddDetail;
      const wait = async () => {
        const colors = await Promise.all(figures.map(itemColor));
        waitingRef.current = [...waitingRef.current, ...colors].slice(-6);
      };
      void wait();
    };
    window.addEventListener(ADD_EVENT, add);
    return () => window.removeEventListener(ADD_EVENT, add);
  }, []);

  return (
    <div ref={rootRef} className="absolute inset-0">
      <canvas ref={bridgeRef} className="absolute top-0 left-0 [image-rendering:pixelated]" />
      <canvas
        ref={trainRef}
        className="absolute left-0 will-change-transform [image-rendering:pixelated]"
      />
    </div>
  );
}
