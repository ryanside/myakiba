import { useEffect, useRef } from "react";
import photoUrl from "@/assets/backgrounds/11-akihabara-bright-bitgrain.webp";
import plateUrl from "@/assets/homepage/street/plate.webp";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "./backdrop";
import type { AddDetail, BackdropPlace } from "./backdrop";
import { COLUMNS, ROWS, readPlate } from "./street/ink";
import type { Plate } from "./street/ink";
import { createLights } from "./street/lights";
import { createSheet } from "./street/sheet";
import type { Stand } from "./street/sheet";

function windowTop(box: HTMLElement): number {
  const app = box.closest("section")?.querySelector("[data-hero-window]");
  return app ? app.getBoundingClientRect().top - box.getBoundingClientRect().top : 0;
}

const NARROW = 640;

/** The street parts for the app window: the yellow tower to its left, the white block to its right. */
const HERO: readonly Stand[] = [
  {
    edges: { right: { solid: 258, gone: 292 }, bottom: { solid: 176, gone: 250 } },
    place: (box, dot) => {
      const narrow = box.clientWidth < NARROW;
      const [column, roof, rise] = narrow ? [178, 51, 22] : [170, 51, 56];
      return { left: -column * dot, top: windowTop(box) - (roof + rise) * dot };
    },
  },
  {
    edges: { left: { solid: 318, gone: 284 }, bottom: { solid: 176, gone: 250 } },
    place: (box, dot) => {
      const narrow = box.clientWidth < NARROW;
      const [column, roof, rise] = narrow ? [420, 15, 44] : [434, 15, 66];
      return { left: box.clientWidth - column * dot, top: windowTop(box) - (roof + rise) * dot };
    },
  },
];

const CLOSING_BOTTOM = { solid: 252, gone: 292 };

const CLOSING: readonly Stand[] = [
  {
    edges: {
      left: { solid: 40, gone: 0 },
      right: { solid: COLUMNS - 41, gone: COLUMNS - 1 },
      bottom: CLOSING_BOTTOM,
    },
    place: (box, dot) => {
      const spare = COLUMNS * dot - box.clientWidth;
      return {
        left: -spare * (spare > 0 ? 0.6 : 0.5),
        top: box.clientHeight - CLOSING_BOTTOM.gone * dot,
      };
    },
  },
];

const STANDS = { hero: HERO, section: HERO, closing: CLOSING } as const satisfies Record<
  BackdropPlace,
  readonly Stand[]
>;

/** The order signs come on in, and the ones that are on from the start. */
const ORDER = {
  hero: [4, 15, 3, 7, 9],
  section: [],
  closing: [2, 12, 1, 7, 10, 3, 14, 6, 8, 11, 4, 15],
} as const satisfies Record<BackdropPlace, readonly number[]>;
const FIRST = { hero: [2, 1, 5, 9], section: [], closing: [5, 9] } as const satisfies Record<
  BackdropPlace,
  readonly number[]
>;
/** The hero's landmarks stay on. Of the rest, this many. */
const LANDMARKS: ReadonlySet<number> = new Set([2, 1, 5]);
const HERO_MOST = 3;

let plates: Promise<Plate> | undefined;

async function load(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

async function buildPlate(): Promise<Plate> {
  const [photo, plate] = await Promise.all([load(photoUrl), load(plateUrl)]);
  return readPlate(photo, plate);
}

const loadPlate = () => (plates ??= buildPlate());

function start(host: HTMLElement, place: BackdropPlace, plate: Plate, still: boolean) {
  const box = host.parentElement ?? host;
  const root = document.documentElement;
  const sheets = STANDS[place].flatMap((stand, i) => {
    const canvas = host.children[i];
    return canvas instanceof HTMLCanvasElement ? [createSheet(canvas, plate, stand)] : [];
  });
  const lights = createLights(still ? plate.signs.map(({ id }) => id) : FIRST[place]);
  const torch = { x: 0, y: 0, strength: 0, wanted: 0 };
  const timers = new Set<number>();
  let request = 0;

  const draw = (now: number) => {
    request = 0;
    torch.strength += (torch.wanted - torch.strength) * 0.12;
    if (Math.abs(torch.wanted - torch.strength) < 0.01) torch.strength = torch.wanted;
    const dark = root.classList.contains("dark");
    for (const sheet of sheets) sheet.draw(dark, (sign) => lights.level(sign, now), torch);
    if (lights.moving(now) || torch.strength !== torch.wanted) wake();
  };
  const wake = () => {
    request ||= requestAnimationFrame(draw);
  };
  const later = (run: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  const light = (id: number) => {
    lights.on(id, performance.now());
    wake();
  };

  const onMove = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType === "touch") return;
    const { top, bottom } = box.getBoundingClientRect();
    torch.x = clientX;
    torch.y = clientY;
    torch.wanted = clientY > top && clientY < bottom ? 1 : 0;
    if (torch.wanted > 0 || torch.strength > 0) wake();
  };
  const onLeave = () => {
    torch.wanted = 0;
    wake();
  };

  let turn = 0;
  const lightNext = () => {
    const lit = lights.lit();
    const order = ORDER.hero;
    const step = order.findIndex((_, i) => {
      const id = order[(turn + i) % order.length];
      return id !== undefined && !lit.includes(id);
    });
    const id = order[(turn + step) % order.length];
    if (step === -1 || id === undefined) return;
    turn += step + 1;
    const passing = lit.filter((other) => !LANDMARKS.has(other));
    const [oldest] = passing;
    if (passing.length >= HERO_MOST && oldest !== undefined) lights.off(oldest, performance.now());
    light(id);
  };
  const onAdd = (event: Event) => {
    const { figures } = (event as CustomEvent<AddDetail>).detail;
    for (const i of figures.keys()) later(lightNext, i * 170);
  };

  const arrival = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      arrival.disconnect();
      for (const [i, id] of ORDER.closing.entries()) later(() => light(id), 350 + i * 190);
    },
    { threshold: 0.35 },
  );
  const themes = new MutationObserver(wake);
  const sizes = new ResizeObserver(() => {
    for (const sheet of sheets) sheet.measure();
  });
  themes.observe(root, { attributeFilter: ["class"] });
  sizes.observe(box);
  for (const sheet of sheets) sheet.measure();
  draw(performance.now());

  if (!still) {
    window.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    if (place === "hero") window.addEventListener(ADD_EVENT, onAdd);
    else arrival.observe(box);
  }

  return () => {
    cancelAnimationFrame(request);
    for (const timer of timers) window.clearTimeout(timer);
    themes.disconnect();
    sizes.disconnect();
    arrival.disconnect();
    window.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerleave", onLeave);
    window.removeEventListener(ADD_EVENT, onAdd);
  };
}

/** Akihabara's main street in ink. Its signs come on in their own colours. */
export default function Street() {
  const place = "hero";
  const ref = useRef<HTMLDivElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    const begin = async () => {
      const plate = await loadPlate();
      if (!gone && ref.current) stop = start(ref.current, place, plate, reduce);
    };
    void begin();
    return () => {
      gone = true;
      stop?.();
    };
  }, [place, reduce]);

  return (
    <div ref={ref} className="absolute inset-0">
      {STANDS[place].map((_, i) => (
        <canvas
          key={i}
          width={COLUMNS}
          height={ROWS}
          className="absolute max-w-none [image-rendering:pixelated]"
        />
      ))}
    </div>
  );
}
