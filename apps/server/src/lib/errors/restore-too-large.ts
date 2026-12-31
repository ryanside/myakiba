import { Failure } from "@/domain/failure";

export class RestoreTooLarge extends Failure(
  "RestoreTooLarge",
  "conflict",
  "This is too much to restore at once. Restore fewer things at a time.",
) {}
