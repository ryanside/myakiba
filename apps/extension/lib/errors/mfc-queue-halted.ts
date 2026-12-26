import { explained } from "./explained";

export class MfcQueueHalted extends explained(
  "MfcQueueHalted",
  (args: { until: number }) =>
    `MFC rate-limited the queue in a row or for long, so it halted until ${new Date(args.until).toISOString()}. Every queued item fails with rate_limited. Refresh the item again after that time.`,
) {}
