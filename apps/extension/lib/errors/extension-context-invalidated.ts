import { summarize } from "./summary";
import { explained } from "./explained";

export class ExtensionContextInvalidated extends explained(
  "ExtensionContextInvalidated",
  (args: { cause: unknown }) =>
    `The extension's runtime threw ${summarize(args.cause).message}, so the extension reloaded or was removed under the page. The bridge detaches and ends every open run as interrupted. Reload the page to reach the extension again.`,
) {}
