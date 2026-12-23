import * as z from "zod";
import { WRITE_LIMITS } from "../shared/write-limits";

/** How long Trash keeps what a delete put there. */
export const TRASH_DAYS = 30;

/** The kinds the Trash page lists: records that no longer exist anywhere else. */
export const SHOWN_TRASH_KINDS = ["order", "collectionItem", "list"] as const;

/**
 * An Owned Order Item taken out of its Order and List Members taken out of a List are kept only so
 * that Undo can put them back, since what they name still exists.
 */
export const TRASH_KINDS = [...SHOWN_TRASH_KINDS, "detachedItem", "listMembers"] as const;

const batchSchema = z.strictObject({ batchId: z.uuid() });
const rowsSchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(WRITE_LIMITS.ids) });

/** Undo names the batch a delete answered, and the Trash page names rows. */
export const restoreBodySchema = z.union([batchSchema, rowsSchema]);
export const purgeBodySchema = z.union([rowsSchema, z.strictObject({ all: z.literal(true) })]);

export type RestoreBody = z.infer<typeof restoreBodySchema>;
export type PurgeBody = z.infer<typeof purgeBodySchema>;

/** What every delete answers. */
export type Deleted = {
  readonly batchId: string;
  /** How many records it deleted or took out. */
  readonly count: number;
  /** How many of them the Trash page shows. The rest still exist, and only Undo puts them back. */
  readonly trashed: number;
  /** The title of the one Trash row it wrote, which for List Members is their List's. */
  readonly title: string | null;
};

/** `recordGone` is a removal whose Order Item, or every record it took out of a List, was deleted since. */
export type TrashReason = "orderGone" | "itemGone" | "listGone" | "recordGone" | "unreadable";

/** What the user reads for each reason, when nothing came back and when some did. */
export const TRASH_REASON_TEXT = {
  orderGone: "Its order is gone. Restore the order first.",
  itemGone: "Its item is no longer in your item database.",
  listGone: "Its list is gone. Restore the list first.",
  recordGone: "What you removed was deleted too. Restore that first.",
  unreadable: "This can't be restored.",
} as const satisfies Record<TrashReason, string>;

/** Every row asked for is in exactly one of `restored`, `left` and `missing`. */
export type Restored = {
  readonly restored: number;
  /** Rows that cannot come back yet. They stay in Trash. */
  readonly left: readonly {
    readonly id: string;
    readonly title: string;
    readonly reason: TrashReason;
  }[];
  /** Ids that name nothing in Trash, such as a row another tab restored. */
  readonly missing: number;
  /** What the restored rows came back without. */
  readonly skipped: {
    /** Order Items that joined another Order since. They stay there. */
    readonly itemsInAnotherOrder: number;
    /** Order Items deleted since, or whose Item is gone. */
    readonly itemsGone: number;
    /** Owned Collection Items that came back outside an Order, because theirs is gone. */
    readonly ordersGone: number;
    /** Collection Items that came back with no Selected Item Release, because theirs is gone. */
    readonly releasesGone: number;
    /** List places whose List, or what they held, is gone. */
    readonly listPlaces: number;
  };
};
