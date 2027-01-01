import { Failure } from "@/domain/failure";

export class ItemsMissing extends Failure(
  "ItemsMissing",
  "not_found",
  "Some items aren't in your Item Database",
) {}
