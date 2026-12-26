import { summarize } from "./summary";
import { explained } from "./explained";

export class TabClosed extends explained(
  "TabClosed",
  (args: { tabId: number; cause: unknown }) =>
    `The browser has no tab ${args.tabId} any more (${summarize(args.cause).message}), so the user or the browser closed it. The extension stops using it. If it was the run's own tab, the run's items fail.`,
) {}
