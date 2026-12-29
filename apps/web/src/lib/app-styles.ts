import { loadFontIfPossible } from "@/lib/load-font";

let loading: Promise<void> | undefined;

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

async function loadFullFonts() {
  await Promise.all([
    loadFontIfPossible('1em "Inter Variable"'),
    loadFontIfPossible('1em "Inter Variable"', "˂˃˶"),
    loadFontIfPossible('1em "Orbitron Variable"'),
  ]);
  document.documentElement.dataset.fullFonts = "";
  drop("style[data-first-letters]");
}

async function load(held: readonly HTMLLinkElement[]) {
  const results = await Promise.allSettled(held.map(fetched));
  loading = undefined;
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  drop("link[data-first-styles]");
  void loadFullFonts();
}

export function appStyles(): Promise<void> | undefined {
  const held = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][disabled]")];
  if (held.length > 0) loading = load(held);
  return loading;
}
