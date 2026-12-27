import { tagged } from "./tagged";

export class ApiRejected extends tagged("ApiRejected")<{
  readonly status: number;
  readonly body: unknown;
  readonly message: string;
}> {}
