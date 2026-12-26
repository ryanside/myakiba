import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export type CaptureRefusal = "not_an_item_page" | "wrong_item" | "sfw_hidden";

const WHY = {
  not_an_item_page: "the scrubbed page does not read as an MFC Item page",
  wrong_item: "the page's canonical link names another Item",
  sfw_hidden: "MFC replaced the Item's picture with its SFW placeholder",
} as const satisfies Record<CaptureRefusal, string>;

export class CaptureRefused extends explained(
  "CaptureRefused",
  (args: { mfcItemId: MfcItemId; reason: CaptureRefusal }) =>
    `The content script did not pick item ${args.mfcItemId}, because ${WHY[args.reason]}. Nothing was stored. The page tells the user what to do.`,
) {}
