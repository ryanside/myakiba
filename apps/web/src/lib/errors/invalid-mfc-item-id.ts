import { tagged } from "@myakiba/utils/errors/tagged";

export class InvalidMfcItemId extends tagged("InvalidMfcItemId")<{ message: string }> {
  constructor() {
    super({ message: "Item not found" });
  }
}
