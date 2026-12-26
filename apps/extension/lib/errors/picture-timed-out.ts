import { explained } from "./explained";

export class PictureTimedOut extends explained(
  "PictureTimedOut",
  (args: { timeoutMs: number }) =>
    `The picture did not arrive within ${args.timeoutMs} ms, so the collector stopped its fetch. The item refreshes without its picture. Check MFC's latency.`,
) {}
