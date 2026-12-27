import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiInvalid extends tagged("ApiInvalid")<{
  readonly body: unknown;
  readonly message: string;
}> {}
