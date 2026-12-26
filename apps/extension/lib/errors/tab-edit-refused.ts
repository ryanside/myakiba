import { summarize } from "./summary";
import { explained } from "./explained";

export class TabEditRefused extends explained(
  "TabEditRefused",
  (args: { tabId: number; op: "update" | "remove"; cause: unknown }) =>
    `The browser refused to ${args.op} tab ${args.tabId}: ${summarize(args.cause).message}. The tab closed, or the user is dragging a tab, during which Chrome edits none. Nothing changed in the tab.`,
) {}
