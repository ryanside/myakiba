import * as z from "zod";
import { WRITE_LIMITS } from "../shared/write-limits";

export const TRASH_DAYS = 30;

export const SHOWN_TRASH_KINDS = ["order", "collectionItem", "list"] as const;

export const TRASH_KINDS = [...SHOWN_TRASH_KINDS, "detachedItem", "listMembers"] as const;

const batchSchema = z.strictObject({ batchId: z.uuid() });
const rowsSchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(WRITE_LIMITS.ids) });

export const restoreBodySchema = z.union([batchSchema, rowsSchema]);
export const purgeBodySchema = z.union([rowsSchema, z.strictObject({ all: z.literal(true) })]);

export type RestoreBody = z.infer<typeof restoreBodySchema>;
export type PurgeBody = z.infer<typeof purgeBodySchema>;

export type Deleted = {
  readonly batchId: string;
  readonly count: number;
  readonly trashed: number;
  readonly title: string | null;
};

export type TrashReason = "orderGone" | "itemGone" | "listGone" | "recordGone" | "unreadable";

export const TRASH_REASON_TEXT = {
  orderGone: "Its order is gone. Restore the order first.",
  itemGone: "Its item is no longer in your item database.",
  listGone: "Its list is gone. Restore the list first.",
  recordGone: "What you removed was deleted too. Restore that first.",
  unreadable: "This can't be restored.",
} as const satisfies Record<TrashReason, string>;

export type Restored = {
  readonly restored: number;
  readonly left: readonly {
    readonly id: string;
    readonly title: string;
    readonly reason: TrashReason;
  }[];
  readonly missing: number;
  readonly skipped: {
    readonly itemsInAnotherOrder: number;
    readonly itemsGone: number;
    readonly ordersGone: number;
    readonly releasesGone: number;
    readonly listPlaces: number;
  };
};
