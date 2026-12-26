import { explained } from "./explained";

export class MfcLoadTimedOut extends explained(
  "MfcLoadTimedOut",
  (args: { timeoutMs: number }) =>
    `An MFC load did not finish within its ${args.timeoutMs} ms turn. The throttle still books the load until it ends. Check MFC's latency.`,
) {}
