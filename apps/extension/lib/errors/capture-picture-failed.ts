import type { MfcItemId } from "@myakiba/mfc/page";
import { summarize } from "./summary";
import { explained } from "./explained";

export class CapturePictureFailed extends explained(
  "CapturePictureFailed",
  (args: { mfcItemId: MfcItemId; cause: unknown }) =>
    `The picture of picked item ${args.mfcItemId} could not be read: ${summarize(args.cause).message}. The pick goes without it, and an Item Refresh can fetch it later. Check the commit picture URL on MFC.`,
) {}
