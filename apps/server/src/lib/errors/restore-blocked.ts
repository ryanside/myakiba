import type { TrashReason } from "@myakiba/contracts/trash/schema";
import { Failure } from "@/domain/failure";

const REASON_MESSAGE = {
  orderGone: "Its order is gone. Restore the order first.",
  itemGone: "Its item is no longer in your item database.",
  listGone: "Its list is gone. Restore the list first.",
  recordGone: "What you removed was deleted too. Restore that first.",
  unreadable: "This can't be restored.",
} as const satisfies Record<TrashReason, string>;

/** Nothing asked for could come back, and all of it is still in Trash. */
export class RestoreBlocked extends Failure(
  "RestoreBlocked",
  "conflict",
  (props: { readonly reason: TrashReason }) => REASON_MESSAGE[props.reason],
) {}
