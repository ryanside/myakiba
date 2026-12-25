import { collection, order } from "@myakiba/db/schema/figure";
import { sql } from "drizzle-orm";

export const realizedOrderDate = sql<
  string | null
>`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;

export const ownItemDate = sql<
  string | null
>`COALESCE(${collection.paymentDate}, ${collection.collectionDate}, ${collection.shippingDate}, ${collection.orderDate})`;

/** A query that reads it joins each item's Order with `itemOrderJoin`. */
export const realizedItemDate = sql<
  string | null
>`CASE WHEN ${collection.orderId} IS NULL THEN ${ownItemDate} ELSE ${realizedOrderDate} END`;
