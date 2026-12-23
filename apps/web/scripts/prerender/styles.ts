import path from "node:path";
import { pageFrom, pageOf, usedCss } from "../used-css";
import { textOf, WEB } from "./files";
import type { Files } from "./files";

const LETTERS = path.join(WEB, "src/prerender");

export const letterFile = (name: string) => Bun.file(path.join(LETTERS, name)).arrayBuffer();

/** What the page writes in the system's font, as it does once the full fonts are there. */
const SYSTEM_LETTERS = "⌘ᵕ˂˃˶";

/** The small fonts have the page's own letters, so new words can need a letter that they lack. */
async function checkLetters(html: string) {
  const known = (await Bun.file(path.join(LETTERS, "letters.txt")).text()) + SYSTEM_LETTERS;
  const words = html
    .replaceAll(/<[^>]*>/gu, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
  const missing = [...new Set(words)].filter(
    (letter) => /\S/u.test(letter) && !known.includes(letter),
  );
  if (missing.length > 0) {
    throw new Error(
      `prerender: add ${missing.join(" ")} to src/prerender/letters.txt and run scripts/first-letters.sh`,
    );
  }
}

async function firstFont(family: string, file: string, weights: string, range = "") {
  const font = Buffer.from(await letterFile(file)).toString("base64");
  return `@font-face{font-family:"${family}";font-weight:${weights};src:url(data:font/woff2;base64,${font}) format("woff2")${range}}`;
}

/**
 * What only the markup that waits for the scripts needs. The small fonts stay until the full ones, which take
 * over letter for letter. A browser paints a page that is still arriving, so what stands beside or under a
 * part that has not come waits for it. Firefox and Safari would take a reader who has scrolled somewhere else
 * as React replaces the markup, so the page keeps no anchor until then. The headline is as tall as add-sentence.tsx makes it, which is its two
 * lines in whole pixels.
 */
const FIRST_VIEW = `
@font-face{font-family:"Inter First";font-weight:400 600;src:local("Helvetica"),local("Segoe UI"),local("Roboto");unicode-range:U+1D55}
html[data-first-view]:not([data-full-fonts]){overflow-anchor:none;--font-sans:"Inter First",ui-sans-serif,system-ui,sans-serif;--font-orbitron:"Orbitron First",ui-sans-serif,sans-serif}
html[data-first-view=Chrome] [data-for]:not([data-for=Chrome]),html[data-first-view=Firefox] [data-for]:not([data-for=Firefox]),html:not([data-first-view=Chrome],[data-first-view=Firefox]) [data-for]:not([data-for=other]){display:none}
@media (width<768px){.home-hero-wall>div:not([class]){aspect-ratio:1.36;max-width:32rem;margin-inline:auto;background:var(--home-shelf) center/100% 100% no-repeat}}
@media (768px<=width<1024px){.home-hero-wall>div:not([class]){height:20rem;background:var(--home-strip) calc(var(--home-gutter) - 20rem*.15/2.56) 0/calc(20rem*8.28/2.56) 20rem no-repeat}}
html[data-first-view] .home-page .animate-appear{animation:none}
html[data-first-view] .home-hero-words>[data-phase]{min-height:round(up,2.8em,1px)}
html[data-first-view] .home-nav:not(:has(+main)) .home-nav-end{visibility:hidden}
html[data-first-view] .home-hero:not(:has(>.home-hero-wall))>.home-hero-app{display:none}
html[data-first-view] .home-hero-app [role=img]{container-type:inline-size}
html[data-first-view] .home-hero-app [role=img]>[style*="visibility:hidden"]{visibility:visible!important;transform:scale(tan(atan2(100cqw,1440px)))!important}
`.replaceAll("\n", "");

/**
 * The 3D shelf writes in Inter before the full one is there. In a browser's eyes this face suits a bold text
 * better than the full one, so src/lib/app-styles.ts takes it out again.
 */
export const shelfLetters = (file: string) =>
  `<style data-first-letters>@font-face{font-family:"Inter Variable";font-weight:600 800;src:url(/${file}) format("woff2")}</style>`;

/** The letters and the styles that the markup needs before any file has come. */
export async function firstStyles(html: string, css: string): Promise<string> {
  await checkLetters(html);
  const fonts = await Promise.all([
    firstFont("Inter First", "inter-first.woff2", "400 600"),
    firstFont(
      "Inter First",
      "inter-marks-first.woff2",
      "400 600",
      ";unicode-range:U+02C2-02C3,U+02F6",
    ),
    firstFont("Orbitron First", "orbitron-first.woff2", "400 900"),
  ]);
  const page = pageOf(`<html class="dark light" lang="en"><body>${html}`);
  const used = usedCss(css, page, { readers: html + FIRST_VIEW, atRest: true });
  return `<style data-first-letters>${fonts.join("")}${used}</style><style>${FIRST_VIEW}</style>`;
}

/**
 * The part of the app's stylesheet that the app's frame and the homepage can use, for the time until the whole
 * one is there. The page's own stylesheets are not in it.
 */
export async function homeStyles(entry: Files, home: Files): Promise<string> {
  const code = await textOf(new Set([...entry.scripts, ...home.scripts]));
  const own = await textOf(home.styles);
  return usedCss(await textOf(entry.styles), pageFrom(code), { readers: code + own });
}
