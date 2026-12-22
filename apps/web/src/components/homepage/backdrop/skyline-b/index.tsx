import { useLayoutEffect, useRef } from "react";
import day from "@/assets/homepage/skyline-b/day.webp";
import night from "@/assets/homepage/skyline-b/night.webp";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useDark } from "../road/use-dark";
import { WetRoad } from "../road/wet-road";
import { DAY, NIGHT, RAIL, dotSize, place } from "./place";
import "./skyline.css";

/** Akihabara's crossing from far back: both sides of the street along the horizon, open sky over
    it, and the whole town in the wet road that runs past the app window. */
export default function Skyline() {
  const ref = useRef<HTMLDivElement>(null);
  const dark = useDark();
  const { reduce } = useMotionPreference();
  const picture = dark ? NIGHT : DAY;
  const src = dark ? night : day;

  useLayoutEffect(() => {
    const scene = ref.current;
    const section = scene?.closest("section");
    if (!scene || !section) return;
    scene.style.setProperty("--columns", `${picture.columns}`);
    scene.style.setProperty("--rail-column", `${RAIL.column}`);
    scene.style.setProperty("--rail-row", `${RAIL.row}`);
    scene.style.setProperty("--rail-span", `${RAIL.span}`);
    const fit = () => {
      const width = section.clientWidth;
      const ratio = window.devicePixelRatio || 1;
      const dot = dotSize(picture, width, ratio);
      // The app window stands a number of pixels below the words, so it has to know their size first.
      section.style.setProperty("--skyline-b-dot", `${dot}px`);
      section.style.setProperty("--skyline-b-grain", `${picture.grain}`);
      const box = section.getBoundingClientRect();
      const ledge = section.querySelector("[data-hero-window]")?.getBoundingClientRect().top;
      const { left, top } = place(picture, {
        width,
        ledge: (ledge ?? box.top) - box.top,
        ratio,
        dot,
      });
      scene.style.left = `${left}px`;
      scene.style.top = `${top}px`;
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
      section.style.removeProperty("--skyline-b-grain");
    };
  }, [picture]);

  return (
    <div ref={ref} className="skyline-b">
      <img alt="" src={src} />
      <WetRoad src={src} columns={picture.columns} kerb={picture.kerb} dark={dark} />
      {reduce || dark ? null : (
        <div className="skyline-b-rail">
          <div className="skyline-b-train" />
        </div>
      )}
    </div>
  );
}
