import { rm } from "node:fs/promises";
import path from "node:path";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { build } from "vite";
import { EXTENSION_MIN_BROWSER_VERSION } from "@myakiba/contracts/shared/extension-browsers";
import type * as Home from "../../src/prerender/home";
import { WEB } from "./files";

const BUNDLE = path.join(WEB, "node_modules/.prerender");

/** The second button depends on the browser, so the file holds each browser's and the head picks one. */
const BROWSERS = {
  Chrome: `Windows Chrome/${EXTENSION_MIN_BROWSER_VERSION}`,
  Firefox: `Windows Firefox/${EXTENSION_MIN_BROWSER_VERSION}`,
  other: "other",
} as const;

/** The extension link or, where there is no extension, the link that stands in its place. */
const SECOND_BUTTON =
  /<a(?=[^>]*data-slot="button")(?:(?!<\/a>)[\s\S])*?(?:Install extension|How it works)[\s\S]*?<\/a>/gu;

const PRELOAD = /<link rel="preload" as="image" href="([^"]+)"[^>]*>/gu;

export type FirstPage = {
  readonly html: string;
  /** The pictures the first screen shows, and those that can wait. */
  readonly first: readonly string[];
  readonly later: readonly string[];
};

/** The homepage as each browser gets it. */
async function renderPages(): Promise<Record<keyof typeof BROWSERS, string>> {
  await build({
    root: WEB,
    logLevel: "warn",
    build: { ssr: "src/prerender/home.tsx", outDir: BUNDLE, emptyOutDir: true },
    ssr: { noExternal: true },
  });
  GlobalRegistrator.register({ url: "https://myakiba.app/" });
  const { renderHome }: typeof Home = await import(path.join(BUNDLE, "home.js"));
  const pages = {
    Chrome: await renderHome(BROWSERS.Chrome),
    Firefox: await renderHome(BROWSERS.Firefox),
    other: await renderHome(BROWSERS.other),
  };
  await GlobalRegistrator.unregister();
  await rm(BUNDLE, { recursive: true });
  return pages;
}

/** One page with every browser's buttons in it. */
function withEveryButton(pages: Record<keyof typeof BROWSERS, string>): string {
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
  return pages.other.replaceAll(SECOND_BUTTON, () => {
    at += 1;
    return buttons.map((found) => found[at]).join("");
  });
}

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

/** Icons and charts are drawn to more digits than a screen can show. */
const withShortPaths = (html: string) =>
  html.replaceAll(/ d="[^"]*"/gu, (drawn) => drawn.replaceAll(/(\.\d\d)\d+/gu, "$1"));

/** The homepage's markup, as the file the server sends has it. */
export async function firstPage(): Promise<FirstPage> {
  return withFirstPictures(withShortPaths(withEveryButton(await renderPages())));
}
