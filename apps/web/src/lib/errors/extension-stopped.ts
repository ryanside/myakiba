import { tagged } from "./tagged";

export class ExtensionStopped extends tagged("ExtensionStopped")<{ message: string }> {
  constructor() {
    super({ message: "The extension stopped. Reload the page and try again" });
  }
}
