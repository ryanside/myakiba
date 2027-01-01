import { tagged } from "@myakiba/utils/errors/tagged";

export class ExtensionStopped extends tagged("ExtensionStopped")<{ message: string }> {
  constructor() {
    super({ message: "Extension stopped. Reload and try again." });
  }
}
