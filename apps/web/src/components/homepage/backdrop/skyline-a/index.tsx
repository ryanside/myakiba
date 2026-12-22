import { useEffect, useLayoutEffect, useRef } from "react";
import type { CSSProperties } from "react";
import day from "@/assets/homepage/skyline-a/day.webp";
import nightOff from "@/assets/homepage/skyline-a/night-off.webp";
import night from "@/assets/homepage/skyline-a/night.webp";
import rain from "@/assets/homepage/skyline-a/rain.webp";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "../backdrop";
import type { AddDetail } from "../backdrop";
import { useVariant } from "../../variants";
import { mixPictures, WetRoad } from "./wet-road";
import "./skyline.css";

const pictures = {
  "--day": `url(${day})`,
  "--night": `url(${night})`,
  "--off": `url(${nightOff})`,
  "--rain": `url(${rain})`,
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

/** The Sotokanda corner of Akihabara: a rainy night with its signs in the wet road, and the day
    after the rain. */
export default function Skyline() {
  const ref = useRef<HTMLDivElement>(null);
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";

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
    const sight = new IntersectionObserver(([entry]) => {
      corner.toggleAttribute("data-away", !entry?.isIntersecting);
    });
    sight.observe(corner);
    window.addEventListener(ADD_EVENT, onAdd);
    return () => {
      sight.disconnect();
      window.removeEventListener(ADD_EVENT, onAdd);
    };
  }, [reduce]);

  return (
    <div ref={ref} className="corner" style={mix ? mixPictures : pictures}>
      <div className="corner-picture" />
      {SIGNS.map(({ name, box }) => (
        <div key={name} className="corner-sign" style={{ clipPath: signClip(box) }} />
      ))}
      {!reduce && mix && <WetRoad />}
      {!reduce && !mix && (
        <>
          <div className="corner-shiver" />
          <div className="corner-shiver" />
        </>
      )}
      {!reduce && <div className="corner-rain" />}
    </div>
  );
}
