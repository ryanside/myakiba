import { summarize } from "./summary";
import { explained } from "./explained";

export class PickHostUnreachable extends explained(
  "PickHostUnreachable",
  (args: { cause: unknown }) =>
    `The MFC page could not reach the extension's background: ${summarize(args.cause).message}. The page's pick did not change. An extension update or removal does this, and reloading the page reaches the new one.`,
) {}
