import { and, eq, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { collection, order } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";

export const orderIsUnpaid = sql`NOT ${order.paid}`;
export const orderIsPaid = sql`${order.paid}`;

// An Order and its items always have one owner. Naming it lets Postgres read only the viewer's rows
// of both tables, where the id alone makes it read every user's.
const inOrder = and(eq(collection.orderId, order.id), eq(collection.userId, order.userId));

/** Each Order's Collection Items. */
export const orderItemsJoin = [collection, inOrder] as const;

/**
 * Each Collection Item's Order, joined once. Every query that reads `itemIsPaid`, `paidItemPrice`
 * or `paidItemCount` joins it with `.leftJoin(...itemOrderJoin)`. A left join on the Order's
 * primary key adds no rows.
 */
export const itemOrderJoin = [order, inOrder] as const;

/** A Collection Item outside an Order counts as paid; an Order Item counts as its Order's Paid. */
export const itemIsPaid = sql`(${collection.orderId} IS NULL OR ${order.paid})`;

export const paidItemPrice = sql<number>`CASE WHEN ${itemIsPaid} THEN ${collection.price} ELSE 0 END`;

export const paidItemCount = sql<number>`COUNT(${collection.id}) FILTER (WHERE ${itemIsPaid})`;

export const orderFees = sql<number>`(${order.shippingFee} + ${order.taxes} + ${order.duties} + ${order.tariffs} + ${order.miscFees})`;

export const orderTotal = sql<number>`COALESCE(SUM(${collection.price}), 0) + ${orderFees}`.mapWith(
  Number,
);
export const orderSpend = sql<number>`CASE WHEN ${orderIsPaid} THEN ${orderTotal} ELSE 0 END`;
export const orderUnpaidCosts = sql<number>`CASE WHEN ${orderIsUnpaid} THEN ${orderTotal} ELSE 0 END`;

export const orderPaidItemCount = sql<number>`CASE WHEN ${orderIsPaid} THEN COUNT(${collection.id}) ELSE 0 END`;

interface SpendSource {
  readonly where: SQL | undefined;
  readonly day: SQL<string | null>;
}

export function selectSpend(
  tx: ReadTx,
  { orders, items }: { readonly orders: SpendSource; readonly items: SpendSource },
  inRange: (day: SQL) => SQL | undefined,
) {
  const paidOrders = tx
    .select({
      day: sql`${orders.day}`.as("day"),
      amount: orderTotal.as("amount"),
      isOrder: sql`TRUE`.as("is_order"),
    })
    .from(order)
    .leftJoin(...orderItemsJoin)
    .where(and(orders.where, orderIsPaid))
    .groupBy(order.id);
  const itemsOutsideOrders = tx
    .select({
      day: sql`${items.day}`.as("day"),
      amount: sql`${collection.price}`.as("amount"),
      isOrder: sql`FALSE`.as("is_order"),
    })
    .from(collection)
    .where(and(items.where, isNull(collection.orderId)));
  const day = sql`spend_rows.day`;
  const amount = sql`spend_rows.amount`;
  const isOrder = sql`spend_rows.is_order`;
  const range = inRange(day);
  const sumWhere = (keep: SQL) =>
    sql<number>`COALESCE(SUM(${amount}) FILTER (WHERE ${keep}), 0)`.mapWith(Number);
  const zero = sql<number>`0`.mapWith(Number);
  const undated = (source: SQL) => (range ? sumWhere(sql`${day} IS NULL AND ${source}`) : zero);

  return tx
    .select({
      spend: range ? sumWhere(range) : sumWhere(sql`TRUE`),
      undatedSpend: { orders: undated(isOrder), items: undated(sql`NOT ${isOrder}`) },
    })
    .from(sql`(${paidOrders} UNION ALL ${itemsOutsideOrders}) AS spend_rows`);
}

export function selectUnpaidCosts(tx: ReadTx, where: SQL | undefined) {
  const byOrder = tx
    .select({
      isUnpaid: sql<boolean>`${orderIsUnpaid}`.as("is_unpaid"),
      unpaidCosts: orderUnpaidCosts.as("unpaid_costs"),
    })
    .from(order)
    .leftJoin(...orderItemsJoin)
    .where(where)
    .groupBy(order.id)
    .as("unpaid_by_order");

  return tx
    .select({
      unpaidOrderCount: sql<number>`COUNT(*) FILTER (WHERE ${byOrder.isUnpaid})`.mapWith(Number),
      unpaidCosts: sql<number>`COALESCE(SUM(${byOrder.unpaidCosts}), 0)`.mapWith(Number),
    })
    .from(byOrder);
}

export function selectOrderTotals(tx: ReadTx, where: SQL | undefined) {
  const byOrder = tx
    .select({
      orderTotal: orderTotal.as("order_total"),
      unpaidCosts: orderUnpaidCosts.as("unpaid_costs"),
    })
    .from(order)
    .leftJoin(...orderItemsJoin)
    .where(where)
    .groupBy(order.id)
    .as("totals_by_order");

  return tx
    .select({
      orderCount: sql<number>`COUNT(*)`.mapWith(Number),
      orderTotal: sql<number>`COALESCE(SUM(${byOrder.orderTotal}), 0)`.mapWith(Number),
      unpaidCosts: sql<number>`COALESCE(SUM(${byOrder.unpaidCosts}), 0)`.mapWith(Number),
    })
    .from(byOrder);
}
