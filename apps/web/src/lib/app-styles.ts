import { loadFont, loadLetters } from "@/lib/load-font";

let loading: Promise<void> | undefined;

/** Turns the stylesheet on, and tells whether it came. */
const fetched = (link: HTMLLinkElement) =>
  new Promise<boolean>((resolve) => {
    link.addEventListener("load", () => resolve(true), { once: true });
    link.addEventListener("error", () => resolve(false), { once: true });
    link.removeAttribute("disabled");
  });

const drop = (selector: string) => {
  for (const element of document.querySelectorAll(selector)) element.remove();
};

/**
 * The small fonts of the homepage's file stay in place until these are there. The marks of the dashboard's
 * greeting have a file of their own, and Chrome leaves out every text of the same weight while it loads.
 */
async function loadFullFonts() {
  await Promise.all([
    loadLetters('1em "Inter Variable"', "a˃ᵕ"),
    loadFont('1em "Orbitron Variable"'),
  ]);
  document.documentElement.dataset.fullFonts = "";
  drop("style[data-first-letters]");
}

async function load(held: readonly HTMLLinkElement[]) {
  const came = await Promise.all(held.map(fetched));
  loading = undefined;
  if (came.includes(false)) return;
  // A rule that stands in two sheets costs twice each time a part of the page is styled again.
  drop("link[data-first-styles]");
  void loadFullFonts();
}

/**
 * The homepage's file comes with the part of the app's stylesheet that page uses, and holds the whole one
 * back. The page asks for it once its first screen is drawn, and it takes over from that part.
 */
export function appStyles(): Promise<void> | undefined {
  const held = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][disabled]")];
  if (held.length > 0) loading = load(held);
  return loading;
}
