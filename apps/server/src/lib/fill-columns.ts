import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import { collection } from "@myakiba/db/schema/figure";

type CollectionColumns = typeof collection.$inferInsert;

type CascadeFill = Exclude<OrderFill, { readonly field: "paid" }>;

export type CascadeColumns = Partial<Pick<CollectionColumns, CascadeFill["field"]>>;

type ItemColumns = Partial<Pick<CollectionColumns, Exclude<ItemFill["field"], "tags">>> & {
  readonly tags?: SQL<string[]>;
};

function withAddedTags(added: readonly string[]): SQL<string[]> {
  const tags = sql.join(
    [...new Set(added)].map((tag) => sql`${tag}`),
    sql`, `,
  );
  return sql<string[]>`${collection.tags} || ARRAY(
    SELECT tag FROM unnest(ARRAY[${tags}]::text[]) WITH ORDINALITY AS added(tag, position)
    WHERE tag <> ALL(${collection.tags})
    ORDER BY position
  )`;
}

export function fillColumns(fill: CascadeFill): CascadeColumns;
export function fillColumns(fill: ItemFill): ItemColumns;
export function fillColumns(fill: ItemFill): ItemColumns {
  switch (fill.field) {
    case "status":
      return { status: fill.value };
    case "price":
      return { price: fill.value };
    case "count":
      return { count: fill.value };
    case "condition":
      return { condition: fill.value };
    case "shop":
      return { shop: fill.value };
    case "orderDate":
      return { orderDate: fill.value };
    case "paymentDate":
      return { paymentDate: fill.value };
    case "shippingDate":
      return { shippingDate: fill.value };
    case "collectionDate":
      return { collectionDate: fill.value };
    case "shippingMethod":
      return { shippingMethod: fill.value };
    case "score":
      return { score: fill.value };
    case "tags":
      return { tags: withAddedTags(fill.value) };
    case "notes":
      return { notes: fill.value };
  }
}
