import type { ErrorSummary } from "./summary";
import { explained } from "./explained";

export class PictureFetchFailed extends explained(
  "PictureFetchFailed",
  (args: { cause: ErrorSummary }) =>
    `The collector's fetch of the picture failed with ${args.cause.name}: ${args.cause.message}. The item refreshes without its picture. Check the network and MFC's availability.`,
) {}
