import { tagged } from "@myakiba/utils/errors/tagged";

export class SessionUnavailable extends tagged("SessionUnavailable")<{
  readonly message: string;
}> {
  constructor() {
    super({ message: "Couldn't check your session" });
  }
}
