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

// Runs after `vite build --manifest`. It writes dist/home.html, which the server sends for `/`: the built page
// with the homepage's markup, the styles and letters its first paint needs, and early requests for the rest.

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
const homeSheet = await addAsset("home.css", homeCss);

const picture = (name: string) => `/${assetsLike(new RegExp(`/${name}-`, "u"))[0]}`;
const themed = (name: string) => ({
  dark: picture(`${name}-dark`),
  light: picture(`${name}-light`),
});

const script = (file: string) => `<link rel="modulepreload" crossorigin href="/${file}">`;
const sheet = (file: string, more = "") =>
  `<link rel="stylesheet" crossorigin${more} href="/${file}">`;

/** What the page needs to answer the reader. */
const code = [...new Set([...entry.scripts, ...route.scripts])].map(script);

/** The 3D shelf, and the headline's later pictures. */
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

/** What index.html asks for at once, and home.html in its own order. */
const REQUESTS =
  /\s*<(?:script type="module"|link rel="(?:modulepreload|stylesheet|preload)")[^>]*>(?:<\/script>)?/gu;
const entryTag = page.match(REQUESTS)?.find((tag) => tag.includes("<script"));
if (entryTag === undefined) throw new Error("prerender: index.html has no script");

// A browser does not fetch a disabled stylesheet, and a script that needs it finds it here and adds no second
// one. It stands before those of the page's parts, which add themselves to the head and have the last word.
const appSheets = [...entry.styles].map((file) => sheet(file, " disabled")).join("");

let html = once(page, /<html lang="en">/u, '<html lang="en" data-first-view>');
html = html.replaceAll(REQUESTS, "");
html = once(
  html,
  '<meta charset="utf-8" />',
  `<meta charset="utf-8" />${await firstStyles(home.html, firstCss)}${shelfLetters(shelfFont)}${appSheets}<script>${FIRST_SCRIPT}</script>`,
);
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
