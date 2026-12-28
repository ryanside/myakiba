import path from "node:path";
import { pageOfCode, pageOfMarkup, usedCss } from "../used-css";
import { textOf, WEB } from "./files";
import type { Files } from "./files";

const LETTERS = path.join(WEB, "src/prerender");

export const letterFile = (name: string) => Bun.file(path.join(LETTERS, name)).arrayBuffer();

const LETTERS_OF_OTHER_FONTS = "⌘ᵕ˂˃˶";

async function checkLetters(html: string) {
  const known = (await Bun.file(path.join(LETTERS, "letters.txt")).text()) + LETTERS_OF_OTHER_FONTS;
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

const HOLD_NO_SCROLL_ANCHOR_UNTIL_REACT =
  "html[data-first-view]:not([data-taken-over]){overflow-anchor:none}";

const GREETING_MARK_FROM_THE_SYSTEM_FONT = `@font-face{font-family:"Inter First";font-weight:400 600;src:local("Helvetica"),local("Segoe UI"),local("Roboto");unicode-range:U+1D55}`;

const FIRST_FONTS_UNTIL_FULL_FONTS = `html[data-first-view]:not([data-full-fonts]){--font-sans:"Inter First","Inter Rest",ui-sans-serif,system-ui,sans-serif;--font-orbitron:"Orbitron First",ui-sans-serif,sans-serif}`;

const ONLY_THIS_BROWSERS_BUTTON =
  "html[data-first-view=Chrome] [data-for]:not([data-for=Chrome]),html[data-first-view=Firefox] [data-for]:not([data-for=Firefox]),html:not([data-first-view=Chrome],[data-first-view=Firefox]) [data-for]:not([data-for=other]){display:none}";

const PICTURE_OF_THE_3D_SHELF = [
  "@media (width<768px){.home-hero-wall>div:not([class]){aspect-ratio:1.36;max-width:32rem;margin-inline:auto;background:var(--home-shelf) center/100% 100% no-repeat}}",
  "@media (768px<=width<1024px){.home-hero-wall>div:not([class]){height:20rem;background:var(--home-strip) calc(var(--home-gutter) - 20rem*.15/2.56) 0/calc(20rem*8.28/2.56) 20rem no-repeat}}",
].join("");

const HEADLINE_AT_REST = [
  "html[data-first-view] .home-page .animate-appear{animation:none}",
  "html[data-first-view] .home-hero-words>[data-phase]{min-height:round(up,2.8em,1px)}",
].join("");

const HIDE_UNTIL_THE_NEXT_PART_ARRIVES = [
  "html[data-first-view] .home-nav:not(:has(+main)) .home-nav-end{visibility:hidden}",
  "html[data-first-view] .home-hero:not(:has(>.home-hero-wall))>.home-hero-app{display:none}",
].join("");

const DASHBOARD_SCALED_WITHOUT_REACT = [
  "html[data-first-view] .home-hero-app [role=img]{container-type:inline-size}",
  'html[data-first-view] .home-hero-app [role=img]>[style*="visibility:hidden"]{visibility:visible!important;transform:scale(tan(atan2(100cqw,1440px)))!important}',
].join("");

const FIRST_VIEW = [
  GREETING_MARK_FROM_THE_SYSTEM_FONT,
  HOLD_NO_SCROLL_ANCHOR_UNTIL_REACT,
  FIRST_FONTS_UNTIL_FULL_FONTS,
  ONLY_THIS_BROWSERS_BUTTON,
  PICTURE_OF_THE_3D_SHELF,
  HEADLINE_AT_REST,
  HIDE_UNTIL_THE_NEXT_PART_ARRIVES,
  DASHBOARD_SCALED_WITHOUT_REACT,
].join("");

const droppedOnceFullFontsLoad = (css: string) => `<style data-first-letters>${css}</style>`;

export async function fontsOfTheShelfAndOfMissingLetters(
  shelf: string,
  core: string,
): Promise<string> {
  const css = await Bun.file(path.join(WEB, "src/fonts/fonts.css")).text();
  const coreLetters = /inter-core\.woff2[^}]*(unicode-range:[^;]+)/u.exec(css)?.[1];
  if (coreLetters === undefined) throw new Error("prerender: fonts.css has no inter-core.woff2");
  const shelfInPlaceOfFullFont = `@font-face{font-family:"Inter Variable";font-weight:600 800;src:url(/${shelf}) format("woff2")}`;
  const lettersNoFirstFontHas = `@font-face{font-family:"Inter Rest";font-weight:100 900;src:url(/${core}) format("woff2");${coreLetters}}`;
  return droppedOnceFullFontsLoad(shelfInPlaceOfFullFont + lettersNoFirstFontHas);
}

export async function firstStyles(html: string, css: string): Promise<string> {
  await checkLetters(html);
  const fonts = await Promise.all([
    firstFont("Inter First", "inter-first.woff2", "400 600"),
    firstFont(
      "Inter First",
      "inter-greeting-marks-first.woff2",
      "400 600",
      ";unicode-range:U+02C2-02C3,U+02F6",
    ),
    firstFont("Orbitron First", "orbitron-first.woff2", "400 900"),
  ]);
  const page = pageOfMarkup(`<html class="dark light" lang="en"><body>${html}`);
  const used = usedCss(css, page, { readers: html + FIRST_VIEW, atRest: true });
  return `${droppedOnceFullFontsLoad(fonts.join("") + used)}<style>${FIRST_VIEW}</style>`;
}

export async function homeStyles(entry: Files, home: Files): Promise<string> {
  const code = await textOf(new Set([...entry.scripts, ...home.scripts]));
  const own = await textOf(home.styles);
  return usedCss(await textOf(entry.styles), pageOfCode(code), { readers: code + own });
}
