import { Failure } from "@/domain/failure";

export class TooManyListMembers extends Failure(
  "TooManyListMembers",
  "conflict",
  "That would put more than 50,000 entries in your Lists. Remove some, then try again.",
) {}
