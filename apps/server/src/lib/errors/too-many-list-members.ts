import { Failure } from "@/domain/failure";

export class TooManyListMembers extends Failure(
  "TooManyListMembers",
  "conflict",
  "Max 50,000 entries in Lists. Remove some.",
) {}
