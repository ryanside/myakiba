import { Failure } from "@/domain/failure";

export class RestoreTooLarge extends Failure(
  "RestoreTooLarge",
  "conflict",
  "Restore fewer at a time",
) {}
