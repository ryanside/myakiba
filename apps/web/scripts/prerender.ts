import { rm } from "node:fs/promises";
import path from "node:path";
import {
  addAsset,
  allFilesOf,
  assetsLike,
  chunkOf,
  DIST,
  filesOf,
  MANIFEST,
  textOf,
} from "./prerender/files";
import { firstPage } from "./prerender/markup";
import { FIRST_SCRIPT, inOrder, START } from "./prerender/scripts";
import { firstStyles, homeStyles, letterFile, shelfLetters } from "./prerender/styles";

const [page, home] = await Promise.all([
  Bun.file(path.join(DIST, "index.html")).text(),
  firstPage(),
]);

const entry = filesOf("index.html");
const routeKey = chunkOf("src/routes/index.tsx");
const route = filesOf(routeKey);
const shelf = filesOf(
  "src/components/homepage/showcase/wall.ts",
  "src/components/homepage/showcase/items/cast.ts",
);

const routeStyles = [...route.styles].filter((file) => !entry.styles.has(file));
const [firstCss, homeCss, shelfFont] = await Promise.all([
  textOf([...entry.styles, ...routeStyles]),
  homeStyles(entry, allFilesOf(routeKey, entry)),
  addAsset("inter-shelf.woff2", await letterFile("inter-shelf.woff2")),
]);
const [fullFont = ""] = assetsLike(/\/inter-latin-opsz-normal-/u);
const homeSheet = await addAsset("home.css", homeCss);

const picture = (name: string) => `/${assetsLike(new RegExp(`/${name}-`, "u"))[0]}`;
const themed = (name: string) => ({
  dark: picture(`${name}-dark`),
  light: picture(`${name}-light`),
});

const script = (file: string) => `<link rel="modulepreload" crossorigin href="/${file}">`;
const sheet = (file: string, more = "") =>
  `<link rel="stylesheet" crossorigin${more} href="/${file}">`;

const code = [...new Set([...entry.scripts, ...route.scripts])].map(script);

const extras = [
  ...[...shelf.scripts]
    .filter((file) => !entry.scripts.has(file) && !route.scripts.has(file))
    .map(script),
  ...home.later.map((src) => `<link rel="preload" as="image" href="${src}">`),
  ...assetsLike(/\/cast-[^/]*\.(?:bin|avif)$/u).map(
    (file) =>
      `<link rel="preload" as="fetch" crossorigin${file.endsWith(".avif") ? ' fetchpriority="low"' : ""} href="/${file}">`,
  ),
];

const once = (text: string, from: string | RegExp, to: string): string => {
  if (text.search(from) === -1) throw new Error(`prerender: ${from} is not in index.html`);
  return text.replace(from, () => to);
};

const REQUESTS =
  /\s*<(?:script type="module"|link rel="(?:modulepreload|stylesheet|preload)")[^>]*>(?:<\/script>)?/gu;
const entryTag = page.match(REQUESTS)?.find((tag) => tag.includes("<script"));
if (entryTag === undefined) throw new Error("prerender: index.html has no script");

// A browser does not fetch a disabled stylesheet, and a script that needs it finds it here and adds no second
// one.
const appSheets = [...entry.styles].map((file) => sheet(file, " disabled")).join("");

// index.html serves every other page too, so only this file may give the homepage's address as its own.
const ADDRESS = [
  '<meta data-site property="og:url" content="https://myakiba.app" />',
  '<link data-site rel="canonical" href="https://myakiba.app" />',
  '<link data-site rel="alternate" hreflang="en" href="https://myakiba.app" />',
  '<link data-site rel="alternate" hreflang="x-default" href="https://myakiba.app" />',
].join("");

let html = once(page, /<html lang="en">/u, '<html lang="en" data-first-view>');
html = html.replaceAll(REQUESTS, "");
html = once(
  html,
  '<meta charset="utf-8" />',
  `<meta charset="utf-8" />${await firstStyles(home.html, firstCss)}${shelfLetters(shelfFont, fullFont)}${appSheets}<script>${FIRST_SCRIPT}</script>`,
);
html = once(html, "</head>", `${ADDRESS}</head>`);
html = once(
  html,
  '<div id="app"></div>',
  [
    `<div id="app"><div class="grid grid-rows-[auto_1fr] min-h-dvh">${home.html}</div></div>`,
    `<template id="home-code">${code.join("")}</template><template id="home-extras">${extras.join("")}</template>`,
    `<script>${inOrder(home.first, themed("shelf"), themed("strip"))}</script>`,
    `${sheet(homeSheet, " data-first-styles")}${routeStyles.map((file) => sheet(file)).join("")}`,
    `<template id="home-start">${entryTag.trim()}</template><script>${START}</script>`,
  ].join(""),
);

await Bun.write(path.join(DIST, "home.html"), html);
await rm(MANIFEST, { recursive: true });
