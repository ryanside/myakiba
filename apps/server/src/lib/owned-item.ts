import { and, eq } from "drizzle-orm";
import { collection, item } from "@myakiba/db/schema/figure";

/**
 * Each Collection Item's Item, joined with `.innerJoin(...collectionItemJoin)`. Both always have one
 * owner. Naming it lets Postgres read only the viewer's Items, where the id alone makes it read
 * every user's.
 */
export const collectionItemJoin = [
  item,
  and(eq(collection.itemId, item.id), eq(collection.userId, item.ownerId)),
] as const;
