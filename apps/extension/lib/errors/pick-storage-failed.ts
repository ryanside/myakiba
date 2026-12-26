import { summarize } from "./summary";
import { explained } from "./explained";

export class PickStorageFailed extends explained(
  "PickStorageFailed",
  (args: { area: "local" | "session"; op: "read" | "write"; cause: unknown }) =>
    `storage.${args.area} would not ${args.op} the picks: ${summarize(args.cause).message}. ${args.op === "read" ? "The extension answers without them" : "The change was not kept"}. Check the browser's storage quota and the extension's storage permission.`,
) {}
