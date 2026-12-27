import { and, eq } from "drizzle-orm";
import { collection, item } from "@myakiba/db/schema/figure";

/**
 * Joins each Collection Item to its Item, as in `.innerJoin(item, ownItem)`. Both always have one
 * owner. Naming it lets Postgres read only the viewer's Items, where the id alone makes it read
 * every user's.
 */
export const ownItem = and(eq(collection.itemId, item.id), eq(collection.userId, item.ownerId));
