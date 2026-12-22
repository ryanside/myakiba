import { useEffect, useRef } from "react";
import { bayer, CATCH_MS, catchLevel, pack } from "@/components/homepage/dither";
import { useVariant } from "@/components/homepage/variants";
import { useMotionPreference } from "@/hooks/use-appearance";

type Rgb = readonly [r: number, g: number, b: number];

/** A sign's colour as the ground passes from its far edge to its heart. */
type Ramp = readonly [far: Rgb, body: Rgb, heart: Rgb];

/** The colours of the signs on Akihabara's main street, by day and by night. */
const SIGNS = {
  yellow: {
    light: [
      [255, 240, 168],
      [255, 210, 31],
      [250, 160, 0],
    ],
    dark: [
      [38, 28, 4],
      [150, 100, 0],
      [250, 184, 0],
    ],
  },
  red: {
    light: [
      [255, 208, 203],
      [255, 92, 78],
      [224, 18, 44],
    ],
    dark: [
      [42, 10, 12],
      [150, 18, 30],
      [238, 36, 52],
    ],
  },
  cyan: {
    light: [
      [204, 244, 251],
      [56, 206, 236],
      [0, 150, 212],
    ],
    dark: [
      [4, 32, 40],
      [0, 100, 128],
      [24, 184, 222],
    ],
  },
  orange: {
    light: [
      [255, 223, 192],
      [255, 140, 46],
      [236, 78, 0],
    ],
    dark: [
      [42, 18, 4],
      [156, 56, 0],
      [246, 104, 12],
    ],
  },
  pink: {
    light: [
      [255, 217, 236],
      [255, 142, 197],
      [240, 62, 151],
    ],
    dark: [
      [40, 10, 26],
      [146, 28, 88],
      [240, 78, 158],
    ],
  },
  lime: {
    light: [
      [240, 249, 178],
      [200, 226, 34],
      [116, 184, 0],
    ],
    dark: [
      [26, 34, 4],
      [92, 122, 0],
      [186, 220, 20],
    ],
  },
} as const satisfies Record<string, { readonly light: Ramp; readonly dark: Ramp }>;

export type SignColor = keyof typeof SIGNS;

const DOT = 3;

/** How near the heart a dot is, from 0 at the far edge to 1. The light stands low and to the sides. */
function nearness(x: number, y: number): number {
  const side = Math.abs(x - 0.5) * 2;
  return 0.06 + 0.86 * y ** 1.15 + 0.16 * side * side * (0.4 + y);
}

function paintGround(canvas: HTMLCanvasElement, ramp: Ramp, brightness: number) {
  const context = canvas.getContext("2d");
  if (!context || canvas.width === 0 || canvas.height === 0) return;
  const { width, height } = canvas;
  const frame = new ImageData(width, height);
  const pixels = new Uint32Array(frame.data.buffer);
  const [far, body, heart] = ramp.map(([r, g, b]) => pack(r, g, b, 255));
  for (let at = 0; at < pixels.length; at++) {
    const x = at % width;
    const y = Math.floor(at / width);
    const limit = bayer(x, y);
    if (brightness <= limit) continue;
    const near = nearness(x / width, y / height) * 2;
    const step = near < 1 ? Number(near > limit) : 1 + Number(near - 1 > limit);
    pixels[at] = [far, body, heart][step] ?? 0;
  }
  context.putImageData(frame, 0, 0);
}

/** How many flat tones the ground has from its far edge to its heart. */
const TONES = 7;

/** The tone this share of the way from the far edge to the heart. */
function toneAt([far, body, heart]: Ramp, share: number): number {
  const [from, to, along] = share < 0.5 ? [far, body, share * 2] : [body, heart, share * 2 - 1];
  const [r, g, b] = [0, 1, 2].map((c) =>
    Math.round((from[c] ?? 0) + ((to[c] ?? 0) - (from[c] ?? 0)) * along),
  );
  return pack(r ?? 0, g ?? 0, b ?? 0, 255);
}

/** The same light in flat bands. It comes on from its heart outwards, one band at a time. */
function paintBands(canvas: HTMLCanvasElement, ramp: Ramp, brightness: number) {
  const context = canvas.getContext("2d");
  if (!context || canvas.width === 0 || canvas.height === 0) return;
  const { width, height } = canvas;
  const frame = new ImageData(width, height);
  const pixels = new Uint32Array(frame.data.buffer);
  const tones = Array.from({ length: TONES }, (_, i) => toneAt(ramp, i / (TONES - 1)));
  const dark = Math.round((1 - brightness) * TONES);
  for (let at = 0; at < pixels.length; at++) {
    const near = nearness((at % width) / width, Math.floor(at / width) / height);
    const band = Math.min(TONES - 1, Math.floor(near * TONES));
    if (band >= dark) pixels[at] = tones[band] ?? 0;
  }
  context.putImageData(frame, 0, 0);
}

/** A tile's ground, lit by one of the street's signs. It comes on when the tile is first seen. */
export function SignGround({ color }: { readonly color: SignColor }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const root = document.documentElement;
    let since = reduce ? -Infinity : Infinity;
    let request = 0;
    const draw = () => {
      request = 0;
      const elapsed = performance.now() - since;
      const ramp = SIGNS[color][root.classList.contains("dark") ? "dark" : "light"];
      if (mix) paintBands(canvas, ramp, catchLevel(elapsed));
      else paintGround(canvas, ramp, catchLevel(elapsed));
      if (elapsed >= 0 && elapsed < CATCH_MS) request = requestAnimationFrame(draw);
    };
    const wake = () => {
      request ||= requestAnimationFrame(draw);
    };
    const sizes = new ResizeObserver(() => {
      canvas.width = Math.ceil(canvas.clientWidth / DOT);
      canvas.height = Math.ceil(canvas.clientHeight / DOT);
      draw();
    });
    const themes = new MutationObserver(wake);
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        since = Math.min(since, performance.now());
        wake();
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    sizes.observe(canvas);
    themes.observe(root, { attributeFilter: ["class"] });
    seen.observe(canvas);
    return () => {
      cancelAnimationFrame(request);
      sizes.disconnect();
      themes.disconnect();
      seen.disconnect();
    };
  }, [color, mix, reduce]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="absolute inset-0 -z-10 size-full [image-rendering:pixelated]"
    />
  );
}
