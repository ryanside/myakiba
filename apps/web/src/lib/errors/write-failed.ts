import { tagged } from "./tagged";

export class WriteFailed extends tagged("WriteFailed")<{
  readonly cause: Error;
  readonly message: string;
}> {}
