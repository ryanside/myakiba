import { getTableColumns, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import * as z from "zod";
import {
  COLLECTION_STATUSES,
  CONDITIONS,
  ORDER_STATUSES,
  RELEASE_DATE_PRECISIONS,
  SHIPPING_METHODS,
} from "@myakiba/contracts/shared/constants";
import type { TRASH_KINDS } from "@myakiba/contracts/trash/schema";
import { collection, list, listMember, order } from "@myakiba/db/schema/figure";
import type { trash } from "@myakiba/db/schema/figure";

/**
 * Raise it when a rename or a removed enum value makes stored rows unreadable, and convert the older
 * versions in `readTrashRow` until the last of them is 30 days old.
 */
export const TRASH_VERSION = 1;

const orderRow = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  shop: z.string(),
  orderDate: z.string().nullable(),
  releaseDate: z.string().nullable(),
  releaseDatePrecision: z.enum(RELEASE_DATE_PRECISIONS),
  paymentDate: z.string().nullable(),
  shippingDate: z.string().nullable(),
  collectionDate: z.string().nullable(),
  shippingMethod: z.enum(SHIPPING_METHODS),
  status: z.enum(ORDER_STATUSES),
  paid: z.boolean(),
  shippingFee: z.number(),
  taxes: z.number(),
  duties: z.number(),
  tariffs: z.number(),
  miscFees: z.number(),
  notes: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const collectionRow = z.object({
  id: z.string(),
  userId: z.string(),
  itemId: z.string(),
  orderId: z.string().nullable(),
  status: z.enum(COLLECTION_STATUSES),
  count: z.number(),
  releaseId: z.string().nullable(),
  score: z.string(),
  price: z.number(),
  shop: z.string(),
  orderDate: z.string().nullable(),
  paymentDate: z.string().nullable(),
  shippingDate: z.string().nullable(),
  collectionDate: z.string().nullable(),
  shippingMethod: z.enum(SHIPPING_METHODS),
  soldFor: z.number().nullable(),
  soldDate: z.string().nullable(),
  tags: z.array(z.string()),
  condition: z.enum(CONDITIONS),
  notes: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const listRow = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  description: z.string(),
  position: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const listMemberRow = z.object({
  id: z.string(),
  listId: z.string(),
  userId: z.string(),
  itemId: z.string().nullable(),
  collectionId: z.string().nullable(),
  orderId: z.string().nullable(),
  position: z.number(),
  createdAt: z.string(),
});

/** Give a field added here a default, since rows already in Trash lack it. */
export const ROW_SCHEMAS = {
  order: orderRow,
  collection: collectionRow,
  list: listRow,
  listMember: listMemberRow,
};

export type CollectionRow = z.infer<typeof collectionRow>;
export type ListMemberRow = z.infer<typeof listMemberRow>;

// A JavaScript Date drops Postgres's microseconds, which would reorder rows made in one millisecond.
const text = (column: AnyPgColumn) => sql<string>`${column}::text`;

export const orderColumns = {
  ...getTableColumns(order),
  createdAt: text(order.createdAt),
  updatedAt: text(order.updatedAt),
};
export const collectionColumns = {
  ...getTableColumns(collection),
  createdAt: text(collection.createdAt),
  updatedAt: text(collection.updatedAt),
};
export const listColumns = {
  ...getTableColumns(list),
  createdAt: text(list.createdAt),
  updatedAt: text(list.updatedAt),
};
export const listMemberColumns = {
  ...getTableColumns(listMember),
  createdAt: text(listMember.createdAt),
};

const members = z.array(listMemberRow);
const SNAPSHOT_SCHEMAS = {
  order: z.object({
    order: orderRow,
    /** The Order Items the delete took with it. */
    items: z.array(collectionRow),
    /** The Owned Order Items it only took out of the Order. */
    detached: z.array(z.object({ id: z.string() })),
    members,
  }),
  collectionItem: z.object({ item: collectionRow, members }),
  list: z.object({ list: listRow, members }),
  detachedItem: z.object({ id: z.string(), orderId: z.string() }),
  listMembers: z.object({ members }),
} as const satisfies Record<(typeof TRASH_KINDS)[number], z.ZodType>;

type Snapshots = { [K in keyof typeof SNAPSHOT_SCHEMAS]: z.infer<(typeof SNAPSHOT_SCHEMAS)[K]> };
type OfKind<K extends keyof Snapshots> = { readonly kind: K; readonly snapshot: Snapshots[K] };

/** What one Trash row holds. */
export type TrashRecord = {
  readonly title: string;
  readonly orderId: string | null;
} & { [K in keyof Snapshots]: OfKind<K> }[keyof Snapshots];

type StoredRow = typeof trash.$inferSelect;

/** Undefined when the row does not parse, which leaves it in Trash. */
export function readTrashRow(row: StoredRow): (StoredRow & TrashRecord) | undefined {
  if (row.version !== TRASH_VERSION) return undefined;
  const parsed = SNAPSHOT_SCHEMAS[row.kind].safeParse(row.snapshot);
  // `kind` chose the schema, a link TS cannot follow through the lookup.
  return parsed.success
    ? ({ ...row, snapshot: parsed.data } as StoredRow & TrashRecord)
    : undefined;
}
