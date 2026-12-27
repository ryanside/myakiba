import type { ItemFetchErrorCode } from "@myakiba/contracts/mfc-items/fetch-errors";
import { tagged } from "@myakiba/utils/errors/tagged";

type Code = ItemFetchErrorCode | "unknown";

const MESSAGE = {
  mfc_signed_out: "Sign in to MyFigureCollection to refresh this item",
  hidden_or_missing:
    "MyFigureCollection did not find this item. It may be gone, or your Content level in MyFigureCollection's Settings > Account may hide it",
  challenge_unsolved: "The MyFigureCollection security check was not completed",
  rate_limited: "MyFigureCollection asked us to slow down. Try again later",
  timeout: "MyFigureCollection took too long to answer",
  unexpected_page: "MyFigureCollection showed an unexpected page",
  unknown: "The extension could not fetch this item",
} as const satisfies Record<Code, string>;

export class MfcItemFetchFailed extends tagged("MfcItemFetchFailed")<{
  code: Code;
  message: string;
}> {
  constructor({ code }: { code: Code }) {
    super({ code, message: MESSAGE[code] });
  }
}
