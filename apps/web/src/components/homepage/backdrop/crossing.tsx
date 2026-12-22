import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "./backdrop";
import type { AddDetail, BackdropProps } from "./backdrop";
import { Stage } from "./crossing/stage";
import { closingStreet, heroStreet } from "./crossing/street";
import type { Box, Street } from "./crossing/street";

const LAYER = "absolute inset-0 size-full [image-rendering:pixelated]";

const themeNow = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/** The element's box in the section, without the entrance's transform. */
function boxIn(section: HTMLElement, element: HTMLElement): Box {
  let left = 0;
  let top = 0;
  let at: Element | null = element;
  while (at instanceof HTMLElement && at !== section) {
    left += at.offsetLeft;
    top += at.offsetTop;
    at = at.offsetParent;
  }
  return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight };
}

/** Every line of words and every button over the road, in the widest form it takes. */
function wordsIn(section: HTMLElement): readonly Box[] {
  const origin = section.getBoundingClientRect();
  const found = section.querySelectorAll(
    "[data-copy] > span, h1, h1 ~ p, h2, a[href]:not([data-hero-window] *)",
  );
  return [...found]
    .flatMap((element) => [...element.getClientRects()])
    .filter((rect) => rect.width > 0)
    .map((rect) => ({
      left: rect.left - origin.left,
      top: rect.top - origin.top,
      right: rect.right - origin.left,
      bottom: rect.bottom - origin.top,
    }));
}

function measure(section: HTMLElement): Street {
  const { offsetWidth: width, offsetHeight: height } = section;
  const window = section.querySelector<HTMLElement>("[data-hero-window]");
  if (window) return heroStreet(width, height, boxIn(section, window), wordsIn(section));
  const room = Number.parseFloat(getComputedStyle(section).paddingBottom);
  return closingStreet(width, height, room, wordsIn(section));
}

/** Chuo-dori on a Sunday: closed to cars, seen from above, and the page is the road. */
export default function Crossing({ place }: BackdropProps) {
  const { reduce } = useMotionPreference();
  const roadRef = useRef<HTMLCanvasElement>(null);
  const shadeRef = useRef<HTMLCanvasElement>(null);
  const peopleRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const road = roadRef.current;
    const shade = shadeRef.current;
    const people = peopleRef.current;
    const section = road?.closest("section");
    if (!road || !shade || !people || !section) return;
    const stage = new Stage({ road, shade, people }, place === "closing", themeNow());

    let frame: number | undefined;
    let last = 0;
    let onScreen = false;
    const step = (now: number) => {
      stage.tick(Math.min(0.05, (now - last) / 1000));
      last = now;
      frame = requestAnimationFrame(step);
    };
    const schedule = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (reduce || !onScreen || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };

    let gone = false;
    const layOut = () => stage.setStreet(measure(section));
    const sizes = new ResizeObserver(layOut);
    sizes.observe(section);
    const afterFonts = async () => {
      await document.fonts.ready;
      if (!gone) layOut();
    };
    void afterFonts();
    const themes = new MutationObserver(() => stage.setTheme(themeNow()));
    themes.observe(document.documentElement, { attributeFilter: ["class"] });
    const sight = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? false;
      schedule();
    });
    sight.observe(section);
    const added = (event: Event) => {
      if (event instanceof CustomEvent)
        stage.give((event as CustomEvent<AddDetail>).detail.figures);
    };
    if (place === "hero") window.addEventListener(ADD_EVENT, added);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      gone = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      sizes.disconnect();
      themes.disconnect();
      sight.disconnect();
      window.removeEventListener(ADD_EVENT, added);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [place, reduce]);

  return (
    <>
      <canvas ref={roadRef} className={LAYER} />
      <canvas ref={shadeRef} className={`${LAYER} opacity-[0.16] dark:opacity-60`} />
      <canvas ref={peopleRef} className={LAYER} />
    </>
  );
}
