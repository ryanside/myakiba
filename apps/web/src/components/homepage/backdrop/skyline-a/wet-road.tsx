import type { CSSProperties } from "react";
import dayRoad from "@/assets/homepage/skyline-a/day-road-mix.webp";
import day from "@/assets/homepage/skyline-a/day-mix.webp";
import nightOff from "@/assets/homepage/skyline-a/night-off-mix.webp";
import nightRoad from "@/assets/homepage/skyline-a/night-road-mix.webp";
import night from "@/assets/homepage/skyline-a/night-mix.webp";
import rain from "@/assets/homepage/skyline-a/rain.webp";
import "./wet-road.css";

export const mixPictures = {
  "--day": `url(${day})`,
  "--night": `url(${night})`,
  "--off": `url(${nightOff})`,
  "--rain": `url(${rain})`,
  "--day-road": `url(${dayRoad})`,
  "--night-road": `url(${nightRoad})`,
} as CSSProperties;

/** The signs' colours in the wet road, whose outlines flow toward you. The picture below already
    holds the first of its eight instants, so a still page leaves this out. */
export const WetRoad = () => <div className="wet-road" />;
