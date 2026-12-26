import { tagged } from "./tagged";

/** The write was made for an account that is no longer the one signed in, so it was not sent. */
export class AccountChanged extends tagged("AccountChanged")<{ readonly message: string }> {
  constructor() {
    super({ message: "Another account signed in, so nothing was saved" });
  }
}
