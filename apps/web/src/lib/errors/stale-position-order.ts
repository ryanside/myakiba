import { tagged } from "@myakiba/utils/errors/tagged";

export class StalePositionOrder extends tagged("StalePositionOrder")<{
  readonly message: string;
}> {}
