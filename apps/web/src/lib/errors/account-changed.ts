import { tagged } from "@myakiba/utils/errors/tagged";

export class AccountChanged extends tagged("AccountChanged")<{ message: string }> {
  constructor() {
    super({ message: "The account changed before this pick was sent" });
  }
}
