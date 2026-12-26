import { asc } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { collection } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";

/** Locks Collection Items in id order, so two routes that write several of them never deadlock. */
export function lockItems(tx: Tx, items: SQL | undefined) {
  return tx
    .select({ id: collection.id })
    .from(collection)
    .where(items)
    .orderBy(asc(collection.id))
    .for("no key update");
}
