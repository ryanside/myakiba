import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiUnreadable extends tagged("ApiUnreadable")<{
  readonly cause: unknown;
  readonly message: string;
}> {}
