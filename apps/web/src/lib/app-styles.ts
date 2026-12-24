import { loadFont, loadLetters } from "@/lib/load-font";

let loading: Promise<void> | undefined;

/** Turns the stylesheet on. One that does not come is held back again, so the next call asks for it again. */
const fetched = (link: HTMLLinkElement) =>
  new Promise<void>((resolve, reject) => {
    const failed = () => {
      link.setAttribute("disabled", "");
      reject(new Error(`The stylesheet ${link.href} did not load`));
    };
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", failed, { once: true });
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
  try {
    await Promise.all(held.map(fetched));
  } finally {
    loading = undefined;
  }
  // A rule that stands in two sheets costs twice each time a part of the page is styled again.
  drop("link[data-first-styles]");
  void loadFullFonts();
}

/**
 * The homepage's file comes with the part of the app's stylesheet that page uses, and holds the whole one
 * back. The page asks for it once its first screen is drawn, and it takes over from that part. Rejects when
 * it does not come, so nobody opens a page that would miss its styles.
 */
export function appStyles(): Promise<void> | undefined {
  const held = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][disabled]")];
  if (held.length > 0) loading = load(held);
  return loading;
}
