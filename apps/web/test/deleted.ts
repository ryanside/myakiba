import type { Deleted, Restored } from "@myakiba/contracts/trash/schema";

export const movedToTrash = (count = 1, title: string | null = null): Deleted => ({
  batchId: crypto.randomUUID(),
  count,
  trashed: count,
  title,
});

/** What the server answers when an Undo brought back all it took. */
export const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};
