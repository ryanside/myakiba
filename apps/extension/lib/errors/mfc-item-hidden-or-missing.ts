import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export class MfcItemHiddenOrMissing extends explained(
  "MfcItemHiddenOrMissing",
  (args: { mfcItemId: MfcItemId }) =>
    `MFC answered item ${args.mfcItemId} as not found to a signed-in session, so the item is hidden or deleted. The item was not refreshed. Check the id on MFC.`,
) {}
