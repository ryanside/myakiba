import { tagged } from "@myakiba/utils/errors/tagged";

export class SessionReloadFailed extends tagged("SessionReloadFailed")<{
  readonly cause: unknown;
  readonly message: string;
}> {
  constructor({ cause }: { readonly cause: unknown }) {
    super({ cause, message: "Couldn't update your session. Refresh to try again." });
  }
}
