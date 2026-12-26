import { summarize } from "./summary";
import { explained } from "./explained";

export class TabQueryFailed extends explained(
  "TabQueryFailed",
  (args: { cause: unknown }) =>
    `The browser would not list the open MFC tabs: ${summarize(args.cause).message}. The item was not fetched. Check the extension's access to MyFigureCollection.`,
) {}
