import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { Stage } from "./crossing/stage";
import { layStreet } from "./crossing/street";

const LAYER = "absolute inset-0 size-full [image-rendering:pixelated]";

const themeNow = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/** Lays the street around the section's `data-app-window`, the app window. */
function streetIn(section: HTMLElement, building: HTMLElement) {
  const origin = section.getBoundingClientRect();
  const box = building.getBoundingClientRect();
  return layStreet(section.offsetWidth, section.offsetHeight, {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  });
}

/** Chuo-dori on a Sunday: closed to cars, seen from above, and everyone carries what they bought. */
export default function Crossing() {
  const { reduce } = useMotionPreference();
  const roadRef = useRef<HTMLCanvasElement>(null);
  const shadeRef = useRef<HTMLCanvasElement>(null);
  const peopleRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const road = roadRef.current;
    const shade = shadeRef.current;
    const people = peopleRef.current;
    const section = road?.closest("section");
    const building = section?.querySelector<HTMLElement>("[data-app-window]");
    if (!road || !shade || !people || !section || !building) return;
    const stage = new Stage({ road, shade, people }, themeNow());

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

    const sizes = new ResizeObserver(() => stage.setStreet(streetIn(section, building)));
    sizes.observe(section);
    sizes.observe(building);
    const themes = new MutationObserver(() => stage.setTheme(themeNow()));
    themes.observe(document.documentElement, { attributeFilter: ["class"] });
    const sight = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      onScreen = entry?.isIntersecting ?? false;
      schedule();
    });
    sight.observe(section);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      sizes.disconnect();
      themes.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [reduce]);

  return (
    <>
      <canvas ref={roadRef} className={LAYER} />
      <canvas ref={shadeRef} className={`${LAYER} opacity-[0.16] dark:opacity-60`} />
      <canvas ref={peopleRef} className={LAYER} />
    </>
  );
}
