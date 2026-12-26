import type { MfcItemId } from "@myakiba/mfc/page";
import { explained } from "./explained";

export class MfcWrongItem extends explained(
  "MfcWrongItem",
  (args: { expected: MfcItemId; found: MfcItemId }) =>
    `MFC answered item ${args.expected} with item ${args.found}'s page. The item was not refreshed. Check the page's canonical link parsing.`,
) {}
