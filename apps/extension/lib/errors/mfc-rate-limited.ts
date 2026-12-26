import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export class MfcRateLimited extends explained(
  "MfcRateLimited",
  (args: { mfcItemId: MfcItemId; status: number; pausedUntil: number }) =>
    `MFC answered item ${args.mfcItemId} with ${args.status}, a rate limit. The queue backs off until ${new Date(args.pausedUntil).toISOString()} and tries the item again.`,
) {}
