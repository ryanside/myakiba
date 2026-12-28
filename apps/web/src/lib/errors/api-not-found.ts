import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiNotFound extends tagged("ApiNotFound")<{
  readonly body: unknown;
  readonly message: string;
}> {}
