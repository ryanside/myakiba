import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { CSSProperties } from "react";
import day from "@/assets/homepage/skyline-a/day.webp";
import nightOff from "@/assets/homepage/skyline-a/night-off.webp";
import night from "@/assets/homepage/skyline-a/night.webp";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "../backdrop";
import type { AddDetail } from "../backdrop";
import { useDark, useFrames } from "../train/stage";
import { CORNER } from "./place";
import type { Theme } from "./place";
import { INSTANTS, paintRoad } from "./road";
import { paintSky } from "./sky";
import "./skyline.css";

const pictures = {
  "--day": `url(${day})`,
  "--night": `url(${night})`,
  "--off": `url(${nightOff})`,
} as CSSProperties;

/** Each sign's place in the switched-off picture, in dots: left, top, right, bottom. */
const SIGNS = [
  { name: "zone", box: [402, 41, 431, 80] },
  { name: "plush", box: [210, 37, 239, 77] },
  { name: "figures", box: [272, 66, 323, 101] },
  { name: "game", box: [162, 42, 179, 71] },
  { name: "capsule", box: [241, 51, 272, 91] },
  { name: "hobby", box: [316, 17, 330, 56] },
] as const;

function signClip([left, top, right, bottom]: (typeof SIGNS)[number]["box"]): string {
  const dots = (count: number) => `calc(${count} * var(--dot))`;
  return `inset(${dots(top)} ${dots(491 - right)} ${dots(104 - bottom)} ${dots(left)})`;
}

/** A tube light's stutter as it comes on. The dark sign on top fades in the same steps. */
const STUTTER = [
  { opacity: 0.45, offset: 0 },
  { opacity: 0.95, offset: 0.12 },
  { opacity: 0.2, offset: 0.26 },
  { opacity: 0.8, offset: 0.36 },
  { opacity: 0, offset: 0.52 },
  { opacity: 0, offset: 1 },
].map((frame) => ({ ...frame, easing: "step-end" }));

function strike(sign: Element | undefined, delay: number) {
  sign?.animate(STUTTER, { duration: 620, delay });
}

/** Seconds that one instant of the road's light stands. */
const BEAT = 0.3;

type Road = {
  readonly theme: Theme;
  readonly rows: number;
  readonly instants: ImageData[];
  since: number;
  shown: number;
};

function show(canvas: HTMLCanvasElement | null, picture: ImageData | undefined) {
  if (!canvas || !picture) return;
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext("2d")?.putImageData(picture, 0, 0);
}

/** The Sotokanda corner of Akihabara: a night with its signs in the wet road, and the day
    after. */
export default function Skyline() {
  const ref = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLCanvasElement>(null);
  const roadRef = useRef<HTMLCanvasElement>(null);
  const flowRef = useRef<Road | null>(null);
  const { reduce } = useMotionPreference();
  const theme = useDark() ? "dark" : "light";

  useLayoutEffect(() => {
    const corner = ref.current;
    const section = corner?.closest("section");
    if (!corner || !section) return;
    show(skyRef.current, paintSky(theme));
    let rows = 0;
    const lay = () => {
      const dot = corner.offsetWidth / CORNER.width;
      const now = Math.ceil((section.offsetHeight - corner.offsetTop) / dot);
      if (now === rows) return;
      rows = now;
      const first = paintRoad(theme, rows, 0);
      show(roadRef.current, first);
      flowRef.current = { theme, rows, instants: [first], since: 0, shown: 0 };
    };
    lay();
    const sizes = new ResizeObserver(lay);
    sizes.observe(section);
    return () => sizes.disconnect();
  }, [theme]);

  const flow = useCallback((seconds: number) => {
    const road = flowRef.current;
    if (!road) return;
    road.since += seconds;
    if (road.since < BEAT) return;
    road.since %= BEAT;
    road.shown = (road.shown + 1) % INSTANTS;
    // An instant is worked out the first time it is due, so the page never waits for all of them.
    const instant = road.instants[road.shown] ?? paintRoad(road.theme, road.rows, road.shown);
    road.instants[road.shown] = instant;
    roadRef.current?.getContext("2d")?.putImageData(instant, 0, 0);
  }, []);
  useFrames(ref, reduce, flow);

  useLayoutEffect(() => {
    const section = ref.current?.closest("section");
    const words = section?.querySelector<HTMLElement>("[data-hero-words]");
    if (!section || !words) return;
    const place = () =>
      section.style.setProperty("--words", `${words.offsetTop + words.offsetHeight}px`);
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(words);
    return () => sizes.disconnect();
  }, []);

  useEffect(() => {
    const corner = ref.current;
    if (reduce || !corner) return;
    const signs = [...corner.querySelectorAll(".corner-sign")];
    strike(signs[0], 500);
    strike(signs[1], 900);
    let turn = 0;
    const onAdd = (event: Event) => {
      const { figures } = (event as CustomEvent<AddDetail>).detail;
      for (const i of figures.keys()) strike(signs[turn++ % signs.length], i * 170);
    };
    window.addEventListener(ADD_EVENT, onAdd);
    return () => window.removeEventListener(ADD_EVENT, onAdd);
  }, [reduce]);

  return (
    <div ref={ref} className="corner" style={pictures}>
      <canvas ref={skyRef} width={CORNER.width} className="corner-sky" />
      <div className="corner-picture" />
      {SIGNS.map(({ name, box }) => (
        <div key={name} className="corner-sign" style={{ clipPath: signClip(box) }} />
      ))}
      <canvas ref={roadRef} width={CORNER.width} className="corner-road" />
    </div>
  );
}
