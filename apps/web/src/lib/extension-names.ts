import type { ExtensionStore } from "@/lib/extension-listings";

export const STORE_NAMES = {
  chromeWebStore: "the Chrome Web Store",
  firefoxAddons: "Firefox Add-ons",
} as const satisfies Record<ExtensionStore, string>;

export const EXTENSION_BUILD_GUIDE =
  "https://github.com/ryanside/myakiba/blob/main/SETUP.md#run-the-extension-against-a-local-instance";

export const EXTENSION_FAQ_ID = "faq-extension";

export const EXTENSION_UPDATE_FAQ_ID = "faq-extension-update";
