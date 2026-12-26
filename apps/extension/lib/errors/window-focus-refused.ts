import { summarize } from "./summary";
import { explained } from "./explained";

export class WindowFocusRefused extends explained(
  "WindowFocusRefused",
  (args: { windowId: number; cause: unknown }) =>
    `The browser would not focus window ${args.windowId}: ${summarize(args.cause).message}. The window may have closed. The tab it holds was not brought forward.`,
) {}
