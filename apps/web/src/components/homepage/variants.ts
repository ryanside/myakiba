import { useSyncExternalStore } from "react";

/** Temporary: the homepage's candidates, until the owner has chosen. Delete with the picker. */
export const VARIANTS = {
  effect: [
    { key: "dither", name: "Dither (now)", ready: true },
    { key: "mix", name: "Full mix (new)", ready: true },
  ],
  hero: [
    { key: "street", name: "Baseline", ready: true },
    { key: "a", name: "A · Corner in the rain", ready: true },
    { key: "b", name: "B · Wide skyline", ready: true },
    { key: "c", name: "C · Drawn skyline", ready: true },
    { key: "d", name: "D · Baseline, finished", ready: true },
  ],
  footer: [
    { key: "a", name: "A · Shops close", ready: true },
    { key: "b", name: "B · Ray of rainbow", ready: true },
    { key: "c", name: "C · Last train", ready: true },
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
