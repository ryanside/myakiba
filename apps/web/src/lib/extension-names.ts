import type { ExtensionStore } from "@/lib/extension-listings";

export const STORE_NAMES = {
  chromeWebStore: "the Chrome Web Store",
  firefoxAddons: "Firefox Add-ons",
} as const satisfies Record<ExtensionStore, string>;

/** The homepage's answers about the extension, which its notices link to. */
export const EXTENSION_FAQ_ID = "faq-extension";

export const EXTENSION_UPDATE_FAQ_ID = "faq-extension-update";
