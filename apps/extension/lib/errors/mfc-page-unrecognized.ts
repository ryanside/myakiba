import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export class MfcPageUnrecognized extends explained(
  "MfcPageUnrecognized",
  (args: { mfcItemId: MfcItemId; status: number }) =>
    `MFC answered item ${args.mfcItemId} with status ${args.status} and a page that is neither the item, a not-found page nor a challenge. The item was not refreshed. Compare the page with readMfcEnvelope's markers.`,
) {}
