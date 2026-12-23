import { rm } from "node:fs/promises";
import path from "node:path";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { build } from "vite";
import * as z from "zod";
import { EXTENSION_MIN_BROWSER_VERSION } from "@myakiba/contracts/shared/extension-browsers";
import { parseJson } from "@myakiba/utils/parse-json";
import type * as Home from "../src/prerender/home";
import { usedCss } from "./used-css";

// Runs after `vite build --manifest`. It writes dist/home.html, which the server sends for `/`: the built page
// with the homepage's markup, the styles and letters its first paint needs, and early requests for the rest.

const WEB = path.join(import.meta.dir, "..");
const DIST = path.join(WEB, process.argv[2] ?? "../server/dist");
const MANIFEST = path.join(DIST, ".vite");
const BUNDLE = path.join(WEB, "node_modules/.prerender");

const manifest = parseJson(
  z.record(
    z.string(),
    z.object({
      file: z.string(),
      imports: z.array(z.string()).default([]),
      css: z.array(z.string()).default([]),
      assets: z.array(z.string()).default([]),
    }),
  ),
  await Bun.file(path.join(MANIFEST, "manifest.json")).text(),
).unwrap();

type Files = { readonly scripts: Set<string>; readonly styles: Set<string> };

/** A chunk with everything it imports. */
function addFiles(key: string, found: Files): Files {
  const chunk = manifest[key];
  if (!chunk) throw new Error(`prerender: ${key} is not in the build`);
  if (found.scripts.has(chunk.file)) return found;
  found.scripts.add(chunk.file);
  for (const style of chunk.css) found.styles.add(style);
  for (const inner of chunk.imports) addFiles(inner, found);
  return found;
}

const filesOf = (key: string) => addFiles(key, { scripts: new Set(), styles: new Set() });

const chunkOf = (part: string) => {
  const key = Object.keys(manifest).find((name) => name.includes(part));
  if (key === undefined) throw new Error(`prerender: no chunk for ${part}`);
  return key;
};

/** The second button depends on the browser, so the file holds each browser's and the head picks one. */
const BROWSERS = {
  Chrome: `Windows Chrome/${EXTENSION_MIN_BROWSER_VERSION}`,
  Firefox: `Windows Firefox/${EXTENSION_MIN_BROWSER_VERSION}`,
  other: "other",
} as const;

/** The extension link or, where there is no extension, the link that stands in its place. */
const SECOND_BUTTON =
  /<a(?=[^>]*data-slot="button")(?:(?!<\/a>)[\s\S])*?(?:Install extension|How it works)[\s\S]*?<\/a>/gu;

async function markup(): Promise<string> {
  await build({
    root: WEB,
    logLevel: "warn",
    build: { ssr: "src/prerender/home.tsx", outDir: BUNDLE, emptyOutDir: true },
    ssr: { noExternal: true },
  });
  GlobalRegistrator.register({ url: "https://myakiba.app/" });
  const { renderHome }: typeof Home = await import(path.join(BUNDLE, "home.js"));
  const pages: Record<string, string> = {};
  for (const [name, browser] of Object.entries(BROWSERS)) pages[name] = await renderHome(browser);
  await GlobalRegistrator.unregister();
  await rm(BUNDLE, { recursive: true });

  const buttons = Object.entries(pages).map(([name, page]) =>
    (page.match(SECOND_BUTTON) ?? []).map((button) =>
      button.replace("<a", `<a data-for="${name}"`),
    ),
  );
  const count = buttons[0]?.length ?? 0;
  if (count === 0 || buttons.some((found) => found.length !== count)) {
    throw new Error("prerender: the browsers' pages do not have the same buttons");
  }
  let at = -1;
  return (pages.other ?? "").replaceAll(SECOND_BUTTON, () => {
    at += 1;
    return buttons.map((found) => found[at]).join("");
  });
}

const letters = async (family: string, file: string, weights: string, range = "") => {
  const font = await Bun.file(path.join(WEB, "src/prerender", file)).arrayBuffer();
  return `@font-face{font-family:"${family}";font-weight:${weights};src:url(data:font/woff2;base64,${Buffer.from(font).toString("base64")}) format("woff2")${range}}`;
};

/** Picks the browser's button, and has the letters ready before the words are laid out. */
const FIRST_SCRIPT = `(function(){var a=navigator.userAgent,v=/(Chrome|Firefox)\\/(\\d+)/.exec(a);document.documentElement.dataset.firstView=v&&v[2]>=${EXTENSION_MIN_BROWSER_VERSION}&&!/Mobile|iPhone|iPod|iPad|Tablet|Android/.test(a)?v[1]:"other";["Inter First","Orbitron First"].forEach(function(f){document.fonts.load("500 16px '"+f+"'")})})()`;

/** What only the markup that waits for the scripts needs. The full fonts take over letter for letter. */
const FIRST_VIEW = `
@font-face{font-family:"Inter First";font-weight:400 600;src:local("Helvetica"),local("Segoe UI"),local("Roboto");unicode-range:U+1D55}
html[data-first-view]{--font-sans:"Inter Variable","Inter First",ui-sans-serif,system-ui,sans-serif;--font-orbitron:"Orbitron Variable","Orbitron First",ui-sans-serif,sans-serif}
html[data-first-view]:not([data-loaded]){--font-sans:"Inter First",ui-sans-serif,system-ui,sans-serif;--font-orbitron:"Orbitron First",ui-sans-serif,sans-serif}
html[data-first-view=Chrome] [data-for]:not([data-for=Chrome]),html[data-first-view=Firefox] [data-for]:not([data-for=Firefox]),html:not([data-first-view=Chrome],[data-first-view=Firefox]) [data-for]:not([data-for=other]){display:none}
@media (width<768px){.home-hero-wall>div:not([class]){aspect-ratio:1.36;max-width:32rem;margin-inline:auto;background:var(--home-shelf) center/100% 100% no-repeat}}
@media (768px<=width<1024px){.home-hero-wall>div:not([class]){height:20rem;background:var(--home-strip) calc(var(--home-gutter) - 20rem*.15/2.56) 0/calc(20rem*8.28/2.56) 20rem no-repeat}}
html[data-first-view] .home-page .animate-appear{animation:none}
html[data-first-view] .home-hero-app [role=img]{container-type:inline-size}
html[data-first-view] .home-hero-app [role=img]>[style*="visibility:hidden"]{visibility:visible!important;transform:scale(tan(atan2(100cqw,1440px)))!important}
`.replaceAll("\n", "");

type FirstPage = {
  readonly html: string;
  /** The pictures the first screen shows, and those that can wait. */
  readonly first: readonly string[];
  readonly later: readonly string[];
};

const PRELOAD = /<link rel="preload" as="image" href="([^"]+)"[^>]*>/gu;

/** The headline takes turns, so the markup has its later pictures too. They wait with the scripts. */
function withFirstPictures(html: string): FirstPage {
  const words = html.indexOf("home-hero-words");
  const app = html.indexOf("home-hero-app");
  const [first = "", ...later] = [...html.slice(words, app).matchAll(/ src="([^"]+)"/gu)].map(
    ([, src = ""]) => src,
  );
  const backdrop = / src="([^"]*akihabara[^"]*)"/u.exec(html.slice(app))?.[1];
  if (first === "" || backdrop === undefined)
    throw new Error("prerender: the first pictures moved");
  const headline = html
    .slice(words, app)
    .replaceAll(/ src="([^"]+)"/gu, (written, src) => (src === first ? written : ""));
  return {
    html: `${html.slice(0, words)}${headline}${html.slice(app)}`.replaceAll(PRELOAD, ""),
    first: [first, backdrop],
    later: [...new Set(later)].filter((src) => src !== first),
  };
}

const [page, rendered] = await Promise.all([
  Bun.file(path.join(DIST, "index.html")).text(),
  markup(),
]);
const home = withFirstPictures(rendered);

const entry = filesOf("index.html");
const route = filesOf(chunkOf("src/routes/index.tsx"));
const wall = filesOf("src/components/homepage/showcase/wall.ts");
const cast = filesOf("src/components/homepage/showcase/items/cast.ts");
const models = Object.values(manifest)
  .flatMap(({ assets, file }) => [...assets, file])
  .filter((file) => /\/cast-[^/]*\.(?:bin|avif)$/u.test(file));

const shelfPicture = (name: string) => {
  const files = Object.values(manifest).flatMap(({ assets }) => assets);
  const found = files.find((file) => file.includes(`/${name}-`));
  if (found === undefined) throw new Error(`prerender: no picture ${name}`);
  return `/${found}`;
};

const styles = [...new Set([...entry.styles, ...route.styles])];
const css = await Promise.all(styles.map((file) => Bun.file(path.join(DIST, file)).text()));
const fonts = await Promise.all([
  letters("Inter First", "inter-first.woff2", "400 600"),
  letters("Inter First", "inter-marks.woff2", "400 600", ";unicode-range:U+02C2-02C3,U+02F6"),
  letters("Orbitron First", "orbitron-first.woff2", "400 900"),
]);

const once = (text: string, from: string | RegExp, to: string): string => {
  if (text.search(from) === -1) throw new Error(`prerender: ${from} is not in index.html`);
  return text.replace(from, () => to);
};

const CODE =
  /\s*<(?:script type="module"|link rel="(?:modulepreload|stylesheet|preload)")[^>]*>(?:<\/script>)?/gu;
const codeTags = [...page.matchAll(CODE)].map(([tag]) => tag.trim());
const entryTag = codeTags.find((tag) => tag.startsWith("<script"));
if (entryTag === undefined) throw new Error("prerender: index.html has no script");

/** What the page needs to answer the reader. */
const code = [
  ...codeTags.filter((tag) => /rel="preload"/u.test(tag)),
  ...[...new Set([...entry.scripts, ...route.scripts])].map(
    (file) => `<link rel="modulepreload" crossorigin href="/${file}">`,
  ),
];

/** The 3D shelf, and the headline's later pictures. */
const extras = [
  ...[...new Set([...wall.scripts, ...cast.scripts])]
    .filter((file) => !entry.scripts.has(file) && !route.scripts.has(file))
    .map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`),
  ...home.later.map((src) => `<link rel="preload" as="image" href="${src}">`),
  ...[...new Set(models)].map((file) =>
    file.endsWith(".bin")
      ? `<link rel="preload" as="fetch" crossorigin href="/${file}">`
      : `<link rel="preload" as="image" crossorigin="anonymous" href="/${file}">`,
  ),
];

/**
 * The files come in the order a reader misses them: the first screen's pictures, or 2 s of waiting for them,
 * then the code, then the 3D shelf.
 */
const IN_ORDER =
  `(function(){var d=document,w=innerWidth,dark=d.documentElement.classList.contains("dark"),first=${JSON.stringify(home.first)};
if(w<1024)first.push(w<768?(dark?"${shelfPicture("shelf-dark")}":"${shelfPicture("shelf-light")}"):(dark?"${shelfPicture("strip-dark")}":"${shelfPicture("strip-light")}"));
function add(id){var part=d.getElementById(id).content,links=[].slice.call(part.children);var all=links.map(ended);d.head.append(part);return Promise.all(all)}
function ended(e){return new Promise(function(done){e.onload=e.onerror=done})}
window.homePictures=Promise.race([Promise.all(first.map(function(src){var i=new Image,end=ended(i);i.src=src;return end})),new Promise(function(done){setTimeout(done,2000)})]);
window.homePictures.then(function(){return add("home-code")}).then(function(){add("home-extras")})})()`.replaceAll(
    "\n",
    "",
  );
/** Stands after the stylesheets, which hold it up, so the page is styled when React takes it over. */
const START = `window.homePictures.then(function(){document.head.append(document.getElementById("home-start").content)})`;

let html = once(page, /<html lang="en">/u, '<html lang="en" data-first-view>');
html = html.replaceAll(CODE, "");
html = once(
  html,
  '<meta charset="utf-8" />',
  `<meta charset="utf-8" /><style>${fonts.join("")}${usedCss(css.join(""), `<html class="dark light">${home.html}`)}${FIRST_VIEW}</style><script>${FIRST_SCRIPT}</script>`,
);
html = once(
  html,
  '<div id="app"></div>',
  [
    `<div id="app"><div class="grid grid-rows-[auto_1fr] min-h-dvh">${home.html}</div></div>`,
    `<template id="home-code">${code.join("")}</template><template id="home-extras">${extras.join("")}</template><script>${IN_ORDER}</script>`,
    ...styles.map((file) => `<link rel="stylesheet" crossorigin href="/${file}">`),
    `<template id="home-start">${entryTag}</template><script>${START}</script>`,
  ].join(""),
);

await Bun.write(path.join(DIST, "home.html"), html);
await rm(MANIFEST, { recursive: true });
