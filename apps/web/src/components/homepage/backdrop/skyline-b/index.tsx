import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import day from "@/assets/homepage/skyline-b/day.webp";
import night from "@/assets/homepage/skyline-b/night.webp";
import { useVariant } from "@/components/homepage/variants";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import * as inMix from "./mix";
import { DAY, FOOT_ROWS, NIGHT, dotSize, place } from "./place";
import "./skyline.css";

function watchTheme(onChange: () => void): () => void {
  const themes = new MutationObserver(onChange);
  themes.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => themes.disconnect();
}

const isDark = () => document.documentElement.classList.contains("dark");

/** Akihabara's crossing from far back: both sides of the street along the horizon, open sky over
    it, and the whole town mirrored in the wet road that runs past the app window. */
export default function Skyline() {
  const ref = useRef<HTMLDivElement>(null);
  const dark = useSyncExternalStore(watchTheme, isDark, () => true);
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";
  const picture = dark ? NIGHT : DAY;
  const images = mix ? inMix : { day, night };

  useLayoutEffect(() => {
    const scene = ref.current;
    const section = scene?.closest("section");
    if (!scene || !section) return;
    const [column, row, span] = picture.rail;
    scene.style.setProperty("--columns", `${picture.columns}`);
    scene.style.setProperty("--rows", `${picture.rows}`);
    scene.style.setProperty("--rail-column", `${column}`);
    scene.style.setProperty("--rail-row", `${row}`);
    scene.style.setProperty("--rail-span", `${span}`);
    scene.style.setProperty("--foot-rows", `${FOOT_ROWS}`);
    const fit = () => {
      const width = section.clientWidth;
      const ratio = window.devicePixelRatio || 1;
      const dot = dotSize(picture, width, ratio);
      // The app window stands a number of dots below the words, so it has to know the dot first.
      section.style.setProperty("--skyline-b-dot", `${dot}px`);
      const box = section.getBoundingClientRect();
      const ledge = section.querySelector("[data-hero-window]")?.getBoundingClientRect().top;
      const { left, top, foot } = place(picture, {
        width,
        ledge: (ledge ?? box.top) - box.top,
        height: box.height,
        ratio,
        dot,
      });
      scene.style.translate = `${left}px ${top}px`;
      scene.style.setProperty("--foot-row", `${foot}`);
    };
    const sizes = new ResizeObserver(fit);
    const sight = new IntersectionObserver(([entry]) => {
      scene.toggleAttribute("data-seen", entry?.isIntersecting ?? false);
    });
    sizes.observe(section);
    sight.observe(section);
    fit();
    return () => {
      sizes.disconnect();
      sight.disconnect();
      section.style.removeProperty("--skyline-b-dot");
    };
  }, [picture]);

  return (
    <div ref={ref} className="skyline-b">
      <img alt="" src={dark ? images.night : images.day} />
      <div className={cn("skyline-b-foot", mix && "skyline-b-foot-mix")} />
      {reduce ? null : (
        <div className="skyline-b-rail">
          <div className="skyline-b-train" />
        </div>
      )}
    </div>
  );
}
