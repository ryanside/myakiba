import { useSyncExternalStore } from "react";

/** Temporary: the homepage's candidates, until the owner has chosen. Delete with the picker. */
export const VARIANTS = {
  headline: [
    { key: "tile", short: "Tile", name: "The place is a cube that gets painted" },
    { key: "words", short: "Words", name: "The words get painted" },
    { key: "shelf", short: "Shelf", name: "The item flies onto the real shelf" },
    { key: "now", short: "Now", name: "The headline as it was" },
  ],
  nav: [
    { key: "side", short: "Side", name: "Beside the shelf, then an island" },
    { key: "join", short: "Join", name: "Two parts that join into an island" },
    { key: "fold", short: "Fold", name: "Always an island, folds while you read" },
    { key: "chapter", short: "Chapter", name: "Leaves with the hero, returns with the chapter" },
    { key: "now", short: "Now", name: "The navigation as it was" },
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
