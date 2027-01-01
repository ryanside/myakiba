import { Failure } from "@/domain/failure";

export class TooManyLists extends Failure(
  "TooManyLists",
  "conflict",
  "Limit is 1,000 Lists. Delete one first.",
) {}
