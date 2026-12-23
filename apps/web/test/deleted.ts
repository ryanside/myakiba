import type { Deleted } from "@myakiba/contracts/trash/schema";

/** What the server answers for a delete that put `count` records in Trash. */
export const movedToTrash = (count = 1, title: string | null = null): Deleted => ({
  batchId: crypto.randomUUID(),
  count,
  trashed: count,
  title,
});
