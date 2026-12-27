import { summarize } from "./summary";
import { explained } from "./explained";

export class TurnAbandoned extends explained(
  "TurnAbandoned",
  (args: { cause: unknown }) =>
    `An MFC load was called off before its answer was read: ${summarize(args.cause).message}. No run waits for it any more, so nothing reads this error. The throttle still books the load until it ends.`,
) {}
