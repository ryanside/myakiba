import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import { WEB_ORIGINS } from "../lib/config";
import { startPageBridge } from "../lib/page-bridge";

export default defineContentScript({
  matches: WEB_ORIGINS.map((origin) => `${origin}/*`),
  runAt: "document_start",
  allFrames: false,
  main() {
    const { origin } = window.location;
    // A Firefox pattern has no port, so it also matches the site's host on another port.
    if (!WEB_ORIGINS.includes(origin)) return;
    startPageBridge({
      page: window,
      origin,
      runtime: {
        connect: () => browser.runtime.connect({ name: "myakiba-bridge" }),
        version: () => browser.runtime.getManifest().version,
        alive: () => browser.runtime?.id !== undefined,
      },
      repeat: (ms, tick) => {
        const timer = setInterval(tick, ms);
        return () => clearInterval(timer);
      },
    });
  },
});
