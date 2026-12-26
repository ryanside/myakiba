import { expect, test } from "bun:test";
import path from "node:path";
import { CATEGORIES } from "@myakiba/contracts/shared/constants";
import { getCategoryColor } from "./category-colors";

const stylesheet = await Bun.file(path.join(import.meta.dir, "../index.css")).text();
const light = stylesheet.slice(stylesheet.indexOf(":root,"), stylesheet.indexOf("\n.dark {"));

function valueOf(property: string): string {
  const value = new RegExp(`${property}: ([^;]+);`, "u").exec(light)?.[1];
  if (value === undefined) throw new Error(`The light theme has no ${property}`);
  return value;
}

/** The light theme's surfaces are greys in oklch, whose luminance is the cube of their lightness. */
function surfaceLuminance(property: string): number {
  const lightness = /^oklch\(([\d.]+) 0 /u.exec(valueOf(property))?.[1];
  if (lightness === undefined) throw new Error(`${property} is not a grey`);
  return Number(lightness) ** 3;
}

function luminanceOf(color: string): number {
  const rgb = Bun.color(color, "[rgb]");
  if (rgb === null) throw new Error(`Cannot read ${color}`);
  const [red, green, blue] = rgb.map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

test.each(CATEGORIES)("%s reads as text on the light theme's page and highlight", (category) => {
  const property = getCategoryColor(category).slice("var(".length, -1);
  const color = luminanceOf(valueOf(property));
  for (const surface of ["--background", "--accent"]) {
    const contrast = (surfaceLuminance(surface) + 0.05) / (color + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  }
});
