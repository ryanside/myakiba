import { Failure } from "@/domain/failure";

export class TooManyOrderItems extends Failure(
  "TooManyOrderItems",
  "conflict",
  "These orders hold more than 5,000 items. Delete fewer orders at once, or remove some items first.",
) {}
