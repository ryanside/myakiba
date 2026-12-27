import { tagged } from "./tagged";

export class ApiInvalid extends tagged("ApiInvalid")<{
  readonly body: unknown;
  readonly message: string;
}> {}
