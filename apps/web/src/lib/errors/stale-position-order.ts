import { tagged } from "./tagged";

export class StalePositionOrder extends tagged("StalePositionOrder")<{
  readonly message: string;
}> {}
