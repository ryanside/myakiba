import { TRASH_REASON_TEXT } from "@myakiba/contracts/trash/schema";
import type { TrashReason } from "@myakiba/contracts/trash/schema";
import { Failure } from "@/domain/failure";

/** Nothing asked for could come back, and all of it is still in Trash. */
export class RestoreBlocked extends Failure(
  "RestoreBlocked",
  "conflict",
  (props: { readonly reason: TrashReason }) => TRASH_REASON_TEXT[props.reason],
) {}
