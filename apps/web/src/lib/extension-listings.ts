export const EXTENSION_STORES = ["chromeWebStore", "firefoxAddons"] as const;

export type ExtensionStore = (typeof EXTENSION_STORES)[number];

export type ExtensionListings = { readonly [Store in ExtensionStore]: string | null };

export const EXTENSION_LISTINGS: ExtensionListings = {
  chromeWebStore:
    "https://chromewebstore.google.com/detail/myakiba/cipiinpifbjbpjnhghkeonigecihoebm",
  firefoxAddons: "https://addons.mozilla.org/addon/myakiba/",
};
