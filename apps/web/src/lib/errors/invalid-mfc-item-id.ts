import { tagged } from "./tagged";

export class InvalidMfcItemId extends tagged("InvalidMfcItemId")<{ message: string }> {
  constructor() {
    super({ message: "Item not found" });
  }
}
