import type { RouterHistory } from "@tanstack/react-router";
import { loadFont } from "@/lib/load-font";

let loading: Promise<void> | undefined;

const ended = (element: Element) =>
  new Promise((resolve) => {
    element.addEventListener("load", resolve, { once: true });
    element.addEventListener("error", resolve, { once: true });
  });

/** The small fonts of the homepage's file stay in place until these are there. */
async function loadFullFonts() {
  await Promise.all([loadFont('1em "Inter Variable"'), loadFont('1em "Orbitron Variable"')]);
  document.documentElement.dataset.fullFonts = "";
  // The face that the 3D shelf wrote with would still be taken for bold text.
  document.querySelector("#shelf-letters")?.remove();
}

async function load(held: HTMLTemplateElement) {
  const sheets = [...held.content.children].map(ended);
  held.replaceWith(held.content);
  await Promise.all(sheets);
  loading = undefined;
  void loadFullFonts();
}

/**
 * The homepage's file comes with the part of the app's stylesheet that page uses, and holds the whole one
 * back. The page asks for it once its first screen is drawn.
 */
export function appStyles(): Promise<void> | undefined {
  const held = document.querySelector<HTMLTemplateElement>("template#app-styles");
  if (held) loading = load(held);
  return loading;
}

/** Every other page needs the whole stylesheet, so a reader who leaves sooner stays until it is there. */
export function leaveWithAppStyles(history: RouterHistory) {
  const release = history.block({
    enableBeforeUnload: false,
    blockerFn: async ({ nextLocation }) => {
      if (nextLocation.pathname === "/") return false;
      await appStyles();
      release();
      return false;
    },
  });
}
