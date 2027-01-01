import { Failure } from "@/domain/failure";

export class TooManyOrderItems extends Failure(
  "TooManyOrderItems",
  "conflict",
  "Over 5,000 items. Delete fewer, or remove items first.",
) {}
