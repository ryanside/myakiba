import { Failure } from "@/domain/failure";

export class CommitIdReused extends Failure(
  "CommitIdReused",
  "conflict",
  "This was already saved with different choices",
) {}
