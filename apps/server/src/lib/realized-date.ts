import { collection, order } from "@myakiba/db/schema/figure";
import { sql } from "drizzle-orm";

export const realizedOrderDate = sql<
  string | null
>`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;

export const ownItemDate = sql<
  string | null
>`COALESCE(${collection.paymentDate}, ${collection.collectionDate}, ${collection.shippingDate}, ${collection.orderDate})`;
