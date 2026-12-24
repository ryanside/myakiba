import { useEffect, useRef } from "react";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { useMotionPreference } from "@/hooks/use-appearance";

/** The foil's colours in the order they repeat, the first one closing the loop. */
const FOIL = ["#ff3f8e", "#ff9a3d", "#ffe04a", "#4fe08a", "#22c4ff", "#8a5bff", "#ff3f8e"];

/** One repeat of the foil and of its glare, in the logo's own units. The logo is 154 wide. */
const FOIL_SPAN = 120;
const GLARE_SPAN = 96;

/** The same name four times, bottom to top: the cut paper, the foil, its glare and the ink. */
const LAYERS = ["paper", "foil", "glare", "ink"] as const;

type Light = { x: number; y: number; roll: number };

/** Where the reader stands: the pointer from the sticker, and how far the page is scrolled. */
function follow(sticker: HTMLElement, foil: Element, glare: Element): () => void {
  const goal: Light = { x: 0, y: 0, roll: window.scrollY };
  const at: Light = { ...goal };
  let frame = 0;

  const draw = () => {
    at.x += (goal.x - at.x) * 0.14;
    at.y += (goal.y - at.y) * 0.14;
    at.roll += (goal.roll - at.roll) * 0.14;
    const slide = at.x * 90 + at.y * 40 + at.roll * 0.22;
    foil.setAttribute("gradientTransform", `translate(${(slide % FOIL_SPAN).toFixed(2)})`);
    glare.setAttribute(
      "gradientTransform",
      `translate(${((-slide * 1.7) % GLARE_SPAN).toFixed(2)})`,
    );
    sticker.style.setProperty("--turn", `${(at.x * 7).toFixed(2)}deg`);
    sticker.style.setProperty("--nod", `${(at.x * -3).toFixed(2)}deg`);
    const left = Math.abs(goal.x - at.x) + Math.abs(goal.y - at.y) + Math.abs(goal.roll - at.roll);
    frame = left > 0.002 ? requestAnimationFrame(draw) : 0;
  };
  const wake = () => {
    if (frame === 0) frame = requestAnimationFrame(draw);
  };
  const onPointer = (event: PointerEvent) => {
    const box = sticker.getBoundingClientRect();
    if (box.top > window.innerHeight) return;
    goal.x = (event.clientX - box.left - box.width / 2) / window.innerWidth;
    goal.y = (event.clientY - box.top - box.height / 2) / window.innerHeight;
    wake();
  };
  const onScroll = () => {
    if (sticker.getBoundingClientRect().top > window.innerHeight * 1.5) return;
    goal.roll = window.scrollY;
    wake();
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("scroll", onScroll);
  };
}

/** The app's name as a die-cut sticker in holographic foil. Its colours slide as the reader moves. */
export function NameSticker() {
  const stickerRef = useRef<HTMLSpanElement>(null);
  const foilRef = useRef<SVGLinearGradientElement>(null);
  const glareRef = useRef<SVGLinearGradientElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const sticker = stickerRef.current;
    const foil = foilRef.current;
    const glare = glareRef.current;
    return sticker && foil && glare && !reduce ? follow(sticker, foil, glare) : undefined;
  }, [reduce]);

  return (
    <span ref={stickerRef} className="home-sticker">
      <svg aria-hidden width="0" height="0" className="absolute">
        <linearGradient
          ref={foilRef}
          id="home-foil"
          gradientUnits="userSpaceOnUse"
          spreadMethod="repeat"
          x1="0"
          y1="0"
          x2={FOIL_SPAN * 0.9}
          y2={FOIL_SPAN * 0.3}
        >
          {FOIL.map((color, i) => (
            <stop key={`${color}-${i}`} offset={i / (FOIL.length - 1)} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient
          ref={glareRef}
          id="home-glare"
          gradientUnits="userSpaceOnUse"
          spreadMethod="repeat"
          x1="0"
          y1="0"
          x2={GLARE_SPAN * 0.9}
          y2={GLARE_SPAN * 0.3}
        >
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.44" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.44" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.54" stopColor="#fff" stopOpacity="0.62" />
          <stop offset="0.54" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </svg>
      {LAYERS.map((layer) => (
        <span key={layer} className={`home-sticker-${layer}`}>
          <MyAkibaLogo size="full" className="my-0 h-auto w-40" />
        </span>
      ))}
    </span>
  );
}
