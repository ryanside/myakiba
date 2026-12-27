import { tagged } from "./tagged";

export class ApiNotFound extends tagged("ApiNotFound")<{
  readonly body: unknown;
  readonly message: string;
}> {}
