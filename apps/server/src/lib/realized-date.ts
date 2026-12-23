import { collection, order } from "@myakiba/db/schema/figure";
import { sql } from "drizzle-orm";

/** An Order's Realized Expense Date. */
export const realizedOrderDate = sql<
  string | null
>`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;

/** The Realized Expense Date of a Collection Item outside an Order. */
export const ownItemDate = sql<
  string | null
>`COALESCE(${collection.paymentDate}, ${collection.collectionDate}, ${collection.shippingDate}, ${collection.orderDate})`;
