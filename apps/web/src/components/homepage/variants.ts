import { useSyncExternalStore } from "react";

/** Temporary: the homepage's candidates, until the owner has chosen. Delete with the picker. */
export const VARIANTS = {
  effect: [
    { key: "dither", short: "Dither", name: "Dither" },
    { key: "led", short: "LED", name: "2 · LED board" },
    { key: "zoom", short: "Zoom", name: "5 · Pixel zoom" },
    { key: "screen", short: "Screen", name: "8 · Screen close-up" },
    { key: "bands", short: "Bands", name: "9 · Flat bands" },
  ],
  hero: [
    { key: "a", short: "A", name: "A · Street corner" },
    { key: "d", short: "D", name: "D · Baseline, finished" },
  ],
} as const;

export type VariantKind = keyof typeof VARIANTS;
export type VariantKey<K extends VariantKind> = (typeof VARIANTS)[K][number]["key"];

const CHOSEN = "home:variant";

export function variantNow<K extends VariantKind>(kind: K): VariantKey<K> {
  const asked = new URLSearchParams(window.location.search).get(kind);
  const options: readonly { readonly key: VariantKey<K> }[] = VARIANTS[kind];
  const [first] = VARIANTS[kind];
  return options.find(({ key }) => key === asked)?.key ?? first.key;
}

export function onVariant(listener: () => void): () => void {
  window.addEventListener(CHOSEN, listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener(CHOSEN, listener);
    window.removeEventListener("popstate", listener);
  };
}

export const useVariant = <K extends VariantKind>(kind: K): VariantKey<K> =>
  useSyncExternalStore(onVariant, () => variantNow(kind));

/** Shows a variant now and keeps it in the address, so a reload or a shared link shows it too. */
export function chooseVariant(kind: VariantKind, key: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set(kind, key);
  // The router patches `replaceState` to load the route again, which would scroll the page.
  History.prototype.replaceState.call(window.history, window.history.state, "", url);
  window.dispatchEvent(new Event(CHOSEN));
}
