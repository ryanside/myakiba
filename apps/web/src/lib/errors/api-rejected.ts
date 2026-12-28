import { tagged } from "@myakiba/utils/errors/tagged";

export class ApiRejected extends tagged("ApiRejected")<{
  readonly status: number;
  readonly body: unknown;
  readonly message: string;
}> {}
