import { Failure } from "@/domain/failure";

export class CommitIdReused extends Failure(
  "CommitIdReused",
  "conflict",
  "Already saved with different choices",
) {}
