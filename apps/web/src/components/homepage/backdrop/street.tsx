import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import nightOffUrl from "@/assets/homepage/street/night-off.webp";
import nightUrl from "@/assets/homepage/street/night.webp";
import dayUrl from "@/assets/homepage/street/day.webp";
import { CATCH_MS, STUTTER } from "@/components/homepage/dither";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "./backdrop";
import type { AddDetail } from "./backdrop";
import "./street.css";

const COLUMNS = 467;
const ROWS = 311;

/** The signs that can go dark, as corners in the picture's own pixels. */
const SIGNS = {
  tower: "187 64, 212 50, 214 50, 245 64, 245 81, 236 82, 236 105, 213 100, 186 108",
  red: "161 94, 185 81, 185 116, 161 125",
  blue: "379 56, 396 49, 400 98, 383 103",
  leftBoard: "282 109, 324 97, 326 141, 284 150",
  towerBoard: "235 82, 270 77, 270 126, 235 130",
} as const;

type Sign = keyof typeof SIGNS;

const outline = (corners: string) =>
  `polygon(${corners
    .split(", ")
    .map((corner) => corner.split(" ").map(Number))
    .map(([x = 0, y = 0]) => `${(x / COLUMNS) * 100}% ${(y / ROWS) * 100}%`)
    .join(", ")})`;

const PATCHES = Object.entries(SIGNS).map(([sign, corners]) => ({
  sign,
  clipPath: outline(corners),
}));

/** Signs that are still dark when the page opens, in the order they come on. */
const LATE = ["red", "blue", "tower"] as const satisfies readonly Sign[];
/** Signs that restart as items are added. */
const RESTART = ["tower", "blue", "red", "towerBoard"] as const satisfies readonly Sign[];

const DARK_STEPS = STUTTER.map(([offset, brightness]) => ({
  offset,
  opacity: 1 - brightness,
  easing: "step-end",
}));

const PICTURES = {
  "--street-day": `url(${dayUrl})`,
  "--street-night": `url(${nightUrl})`,
  "--street-off": `url(${nightOffUrl})`,
} as CSSProperties;

/** Akihabara's main street, by day in light mode and lit by its own signs in dark mode. */
export function Street() {
  const ref = useRef<HTMLDivElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    if (reduce) return;
    const switchOn = (sign: Sign, delay: number) => {
      ref.current
        ?.querySelector(`[data-sign="${sign}"]`)
        ?.animate(DARK_STEPS, { duration: CATCH_MS, delay, fill: "backwards" });
    };
    for (const [i, sign] of LATE.entries()) switchOn(sign, 500 + i * 260);

    let turn = 0;
    const onAdd = (event: Event) => {
      const { figures } = (event as CustomEvent<AddDetail>).detail;
      for (const i of figures.keys()) {
        const sign = RESTART[turn % RESTART.length];
        if (sign) switchOn(sign, i * 170);
        turn++;
      }
    };
    window.addEventListener(ADD_EVENT, onAdd);
    return () => window.removeEventListener(ADD_EVENT, onAdd);
  }, [reduce]);

  return (
    <div ref={ref} aria-hidden data-backdrop className="street" style={PICTURES}>
      {PATCHES.map(({ sign, clipPath }) => (
        <div key={sign} data-sign={sign} className="street-sign" style={{ clipPath }} />
      ))}
    </div>
  );
}
