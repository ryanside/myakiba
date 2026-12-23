import { useSyncExternalStore } from "react";

/** Temporary: the homepage's candidates, until the owner has chosen. Delete with the picker. */
export const VARIANTS = {
  bar: [
    { key: "rim", short: "3px", name: "In dark mode: black with a 3px white rim" },
    { key: "rim-2", short: "2px", name: "In dark mode: black with a 2px white rim" },
    { key: "rim-1-5", short: "1.5px", name: "In dark mode: black with a 1.5px white rim" },
    { key: "rim-1", short: "1px", name: "In dark mode: black with a 1px white rim" },
    { key: "flip", short: "Opposite", name: "In dark mode: white" },
  ],
} as const;

export type VariantKind = keyof typeof VARIANTS;
export type VariantKey<K extends VariantKind> = (typeof VARIANTS)[K][number]["key"];

const CHOSEN = "home:variant";

function variantNow<K extends VariantKind>(kind: K): VariantKey<K> {
  const asked = new URLSearchParams(window.location.search).get(kind);
  const options: readonly { readonly key: VariantKey<K> }[] = VARIANTS[kind];
  const [first] = VARIANTS[kind];
  return options.find(({ key }) => key === asked)?.key ?? first.key;
}

function onVariant(listener: () => void): () => void {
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
