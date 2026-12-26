import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export class MfcSignedOut extends explained(
  "MfcSignedOut",
  (args: { mfcItemId: MfcItemId }) =>
    `MFC answered item ${args.mfcItemId} with a 404 and no user menu, so the browser's MFC session is signed out. The item was not refreshed. Sign in to MFC and refresh it again.`,
) {}
