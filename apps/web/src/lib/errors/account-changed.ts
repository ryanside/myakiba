import { tagged } from "./tagged";

/** The account the write was made for is no longer the one signed in, whether it was sent or not. */
export class AccountChanged extends tagged("AccountChanged")<{ readonly message: string }> {
  constructor() {
    super({ message: "Another account signed in since" });
  }
}
