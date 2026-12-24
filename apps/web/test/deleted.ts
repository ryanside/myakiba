import type { Deleted } from "@myakiba/contracts/trash/schema";

export const movedToTrash = (count = 1, title: string | null = null): Deleted => ({
  batchId: crypto.randomUUID(),
  count,
  trashed: count,
  title,
});
