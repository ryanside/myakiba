import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiUnreachable extends tagged("ApiUnreachable")<{
  readonly cause: unknown;
  readonly message: string;
}> {}
