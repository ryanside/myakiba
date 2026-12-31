import { Failure } from "@/domain/failure";

export class TooManyLists extends Failure(
  "TooManyLists",
  "conflict",
  "You have reached the limit of 1,000 Lists. Delete one you no longer need, then try again.",
) {}
