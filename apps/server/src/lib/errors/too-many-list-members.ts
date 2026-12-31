import { Failure } from "@/domain/failure";

export class TooManyListMembers extends Failure(
  "TooManyListMembers",
  "conflict",
  "Your Lists already hold as much as they can, 50,000 entries in all. Remove some, then try again.",
) {}
