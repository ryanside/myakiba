import { Failure } from "@/domain/failure";

export class ReleaseNotOfItem extends Failure(
  "ReleaseNotOfItem",
  "not_found",
  "Chosen release doesn't match this item",
) {}
