import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiServerError extends tagged("ApiServerError")<{
  readonly status: number;
  readonly body: unknown;
  readonly message: string;
}> {}
