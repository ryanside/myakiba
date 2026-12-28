import { browser } from "wxt/browser";
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { ORIGINS } from "../lib/config";
import { startMfcPicking } from "../lib/mfc-page/start";

// wxt.config.ts declares this content script. WXT wraps a .content.ts one in a context that dispatches an event MFC's
// own scripts can see on every load, and no option turns that off.
export default defineUnlistedScript(() => {
  startMfcPicking({
    window,
    runtime: browser.runtime,
    fetch: (url, init) => fetch(url, init),
    origins: ORIGINS,
  });
});
