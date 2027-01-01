import type { ItemFetchErrorCode } from "@myakiba/contracts/mfc-items/fetch-errors";
import { tagged } from "@myakiba/utils/errors/tagged";

type Code = ItemFetchErrorCode | "unknown";

const MESSAGE = {
  mfc_signed_out: "Sign in to MFC first",
  hidden_or_missing: "Not found on MFC. May be gone or hidden by Content level.",
  challenge_unsolved: "MFC security check wasn't finished",
  rate_limited: "MFC asked us to slow down. Try again later.",
  timeout: "MFC timed out",
  unexpected_page: "MFC returned an unexpected page",
  unknown: "The extension couldn't fetch this item",
} as const satisfies Record<Code, string>;

export class MfcItemFetchFailed extends tagged("MfcItemFetchFailed")<{
  code: Code;
  message: string;
}> {
  constructor({ code }: { code: Code }) {
    super({ code, message: MESSAGE[code] });
  }
}
