import { summarize } from "./summary";
import { explained } from "./explained";

export class TabOpenFailed extends explained(
  "TabOpenFailed",
  (args: { windowId: number; cause: unknown }) =>
    `The browser would not open a tab in window ${args.windowId}: ${summarize(args.cause).message}. The window may have closed. The item was not fetched. Check that the run's window is still open.`,
) {}
