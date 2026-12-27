import { tagged } from "@myakiba/utils/errors/tagged";

export class WriteFailed extends tagged("WriteFailed")<{
  readonly cause: Error;
  readonly message: string;
}> {}
