import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { collection, item_release, order } from "./schema/figure";
import type { Tx } from "./tx";

const precisionRank = sql`CASE ${item_release.datePrecision} WHEN 'year' THEN 2 WHEN 'month' THEN 1 ELSE 0 END`;

/**
 * Locks the Orders the matched Collection Items are in, then the items, each in id order, the
 * order every route that writes an Order and its items takes. It reads which Orders those are
 * before it holds the items, so when a locked item is in an Order it did not lock, it gives back
 * every lock it took and reads them again. The item moved there meanwhile, or the Order was deleted
 * before its lock and came back from Trash. It answers how many items it locked, since one that was
 * missing may come back from Trash before the caller writes.
 */
export async function lockCollectionItemsAfterTheirOrders(
  tx: Tx,
  items: SQL | undefined,
): Promise<number> {
  for (;;) {
    const orders = await tx
      .selectDistinct({ id: collection.orderId })
      .from(collection)
      .where(and(items, isNotNull(collection.orderId)));
    const orderIds = orders.flatMap(({ id }) => (id === null ? [] : [id]));
    await tx.execute(sql`SAVEPOINT lock_items_after_orders`);
    const lockedOrders =
      orderIds.length === 0
        ? []
        : await tx
            .select({ id: order.id })
            .from(order)
            .where(inArray(order.id, orderIds))
            .orderBy(asc(order.id))
            .for("no key update");
    const lockedOrderIds = new Set(lockedOrders.map(({ id }) => id));
    const locked = await tx
      .select({ orderId: collection.orderId })
      .from(collection)
      .where(items)
      .orderBy(asc(collection.id))
      .for("no key update");
    if (locked.every(({ orderId }) => orderId === null || lockedOrderIds.has(orderId))) {
      await tx.execute(sql`RELEASE SAVEPOINT lock_items_after_orders`);
      return locked.length;
    }
    await tx.execute(sql`ROLLBACK TO SAVEPOINT lock_items_after_orders`);
  }
}

/** Writes the Orders of these items, so a caller that found the items first locks them with lockCollectionItemsAfterTheirOrders. */
export async function advanceOrderReleaseDatesForCollectionItems(
  tx: Tx,
  collectionItemIds: readonly string[],
): Promise<void> {
  if (collectionItemIds.length === 0) return;

  const affectedOrderIds = tx
    .select({ orderId: collection.orderId })
    .from(collection)
    .where(and(inArray(collection.id, [...collectionItemIds]), isNotNull(collection.orderId)));

  const latestReleaseByOrder = tx
    .selectDistinctOn([collection.orderId], {
      orderId: collection.orderId,
      releaseDate: sql<string>`${item_release.date}`.as("latest_selected_release_date"),
      precision: sql<string>`${item_release.datePrecision}`.as("latest_selected_release_precision"),
    })
    .from(collection)
    .innerJoin(item_release, eq(collection.releaseId, item_release.id))
    .where(inArray(collection.orderId, affectedOrderIds))
    .orderBy(collection.orderId, desc(item_release.date), desc(precisionRank))
    .as("latest_release_by_order");

  await tx
    .update(order)
    .set({
      releaseDate: sql`${latestReleaseByOrder.releaseDate}`,
      releaseDatePrecision: sql`${latestReleaseByOrder.precision}`,
      updatedAt: new Date(),
    })
    .from(latestReleaseByOrder)
    .where(
      and(
        eq(order.id, latestReleaseByOrder.orderId),
        or(isNull(order.releaseDate), lt(order.releaseDate, latestReleaseByOrder.releaseDate)),
      ),
    );
}
