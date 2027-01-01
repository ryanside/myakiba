import type { MfcPageProblem } from "@myakiba/mfc/parse";
import { Failure } from "@/domain/failure";

const PROBLEM_MESSAGE = {
  challenge: "MFC showed a security check instead",
  not_found: "MyFigureCollection did not show this item",
  not_an_item_page: "Not an MFC item page",
  wrong_item: "The page is for a different item",
  sfw_hidden: "Turn off SFW mode on MFC to save NSFW items",
  missing_title: "The item page has no title",
  missing_category: "The item page has no category",
  unsupported_category: "This item category is not supported",
  too_large: "Page is too large to be an MFC item page",
} as const satisfies Record<MfcPageProblem["kind"], string>;

export class MfcPageRejected extends Failure(
  "MfcPageRejected",
  "bad_request",
  (props: { readonly problem: MfcPageProblem["kind"] }) => PROBLEM_MESSAGE[props.problem],
) {}
