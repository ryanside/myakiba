import {
  pgTable,
  text,
  timestamp,
  integer,
  date,
  uuid,
  decimal,
  bigint,
  jsonb,
  index,
  uniqueIndex,
  check,
  boolean,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { createId } from "../create-id";
import {
  CATEGORIES,
  COLLECTION_STATUSES,
  CONTENT_LABELS,
  SHIPPING_METHODS,
  ORDER_STATUSES,
  CONDITIONS,
  RELEASE_DATE_PRECISIONS,
} from "@myakiba/contracts/shared/constants";
import { NO_SCALE } from "@myakiba/contracts/shared/scale";
import type { AddCommitResponse } from "@myakiba/contracts/add/schema";
import { TRASH_KINDS } from "@myakiba/contracts/trash/schema";

const releasePrecisionIn = (column: AnyPgColumn) => sql`${column} IN ('day', 'month', 'year')`;

export const item = pgTable(
  "item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    externalId: integer("external_id"),
    source: text("source").$type<"mfc" | "custom">().notNull().default("mfc"),
    title: text("title").notNull(),
    mfcTitle: text("mfc_title"),
    numbering: text("numbering"),
    category: text("category", {
      enum: CATEGORIES,
    }),
    version: text("version").array(),
    scale: text("scale").default(NO_SCALE).notNull(),
    height: integer("height"),
    width: integer("width"),
    depth: integer("depth"),
    // Unused. Removing it needs a DROP COLUMN step, because push stops to ask about lost data.
    mfcMetadataVersion: integer("mfc_metadata_version").notNull().default(0),
    contentLabel: text("content_label", { enum: CONTENT_LABELS }),
    mfcRatingId: integer("mfc_rating_id"),
    legacyImageUrl: text("image"),
    imageKey: text("image_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("item_owner_id_source_external_id_idx").on(t.ownerId, t.source, t.externalId),
    index("item_title_trgm_idx").using("gin", t.title.op("gin_trgm_ops")),
  ],
);

/**
 * Every picture each user stored, by key. A save writes its row before it stores the picture,
 * so the rows bound what an account stores, whether or not an Item still shows the picture.
 * Every reservation stamps `reserved_at`, even of a key the owner already recorded, so a future
 * deleter can spare a key a save reserved recently. Deletion will only ever consider
 * `items/<64 hex>.<ext>` keys.
 */
export const picture = pgTable(
  "picture",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    reservedAt: timestamp("reserved_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("picture_owner_id_key_idx").on(t.ownerId, t.key)],
);

export const item_release = pgTable(
  "item_release",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: text("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    datePrecision: text("date_precision", { enum: RELEASE_DATE_PRECISIONS }).notNull(),
    type: text("type"),
    price: bigint("price", { mode: "number" }),
    priceCurrency: text("price_currency"),
    barcode: text("barcode"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("item_release_item_id_date_created_at_idx").on(
      t.itemId,
      t.date.desc(),
      t.createdAt.desc(),
    ),
    index("item_release_date_item_id_idx").on(t.date, t.itemId),
    check("item_release_date_precision_check", releasePrecisionIn(t.datePrecision)),
  ],
);

export const entry = pgTable(
  "entry",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    externalId: integer("external_id"),
    source: text("source").$type<"mfc" | "custom">().notNull().default("mfc"),
    category: text("category").notNull(), // classifications, origin, character, company, artist, material, event
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("entry_name_category_idx").on(t.name, t.category),
    index("entry_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    uniqueIndex("entry_owner_id_source_external_id_idx").on(t.ownerId, t.source, t.externalId),
  ],
);

export const entry_to_item = pgTable(
  "entry_to_item",
  {
    ownerId: text("owner_id").notNull(),
    entryId: text("entry_id")
      .notNull()
      .references(() => entry.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    role: text("role"), // Legacy first role retained for compatibility.
    // Rows created before `roles` was added use `role` when this array is empty.
    roles: text("roles")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceLabel: text("source_label"),
    materialPercentage: decimal("material_percentage", {
      precision: 5,
      scale: 2,
      mode: "number",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "entry_to_item_material_percentage_check",
      sql`${t.materialPercentage} IS NULL OR (${t.materialPercentage} >= 0 AND ${t.materialPercentage} <= 100)`,
    ),
    // Drizzle Kit 0.31 repeatedly rebuilds composite primary keys during push.
    uniqueIndex("entry_to_item_entry_id_item_id_idx").on(t.entryId, t.itemId),
    index("entry_to_item_item_id_idx").on(t.itemId),
    index("entry_to_item_item_id_entry_id_idx").on(t.itemId, t.entryId),
  ],
);

export const collection = pgTable(
  "collection",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    orderId: text("order_id").references(() => order.id, {
      onDelete: "set null",
    }),
    status: text("status", {
      enum: COLLECTION_STATUSES,
    })
      .notNull()
      .default("Owned"),
    count: integer("count").default(1).notNull(),
    releaseId: uuid("release_id").references(() => item_release.id, {
      onDelete: "set null",
    }),
    score: decimal("score", { precision: 3, scale: 1 }).default("0.0").notNull(),
    price: bigint("price", { mode: "number" }).default(0).notNull(),
    shop: text("shop").default("").notNull(),
    orderDate: date("order_date", { mode: "string" }),
    paymentDate: date("payment_date", { mode: "string" }),
    shippingDate: date("shipping_date", { mode: "string" }),
    collectionDate: date("collection_date", { mode: "string" }),
    shippingMethod: text("shipping_method", {
      enum: SHIPPING_METHODS,
    })
      .default("n/a")
      .notNull(),
    soldFor: bigint("sold_for", { mode: "number" }),
    soldDate: date("sold_date", { mode: "string" }),
    // A database array default produces a non-idempotent diff in Drizzle Kit 0.31.
    tags: text("tags")
      .array()
      .$defaultFn(() => [])
      .notNull(),
    condition: text("condition", {
      enum: CONDITIONS,
    })
      .default("New")
      .notNull(),
    notes: text("notes").default("").notNull(),
    manualRank: integer("manual_rank"),
    orderRank: integer("order_rank"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("collection_user_id_status_created_at_idx").on(t.userId, t.status, t.createdAt.desc()),
    index("collection_user_id_item_id_idx").on(t.userId, t.itemId),
    index("collection_owned_user_id_item_id_idx")
      .on(t.userId, t.itemId)
      .where(sql`${t.status} = 'Owned'`),
    index("collection_owned_user_id_shop_idx")
      .on(t.userId, t.shop)
      .where(sql`${t.status} = 'Owned' AND ${t.shop} <> ''`),
    index("collection_order_id_user_id_idx").on(t.orderId, t.userId),
    index("collection_item_id_idx").on(t.itemId),
    index("collection_release_id_idx")
      .on(t.releaseId)
      .where(sql`${t.releaseId} IS NOT NULL`),
  ],
);

export const order = pgTable(
  "order",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    shop: text("shop").default("").notNull(),
    orderDate: date("order_date", { mode: "string" }),
    releaseDate: date("release_date", { mode: "string" }),
    releaseDatePrecision: text("release_date_precision", { enum: RELEASE_DATE_PRECISIONS })
      .default("day")
      .notNull(),
    paymentDate: date("payment_date", { mode: "string" }),
    shippingDate: date("shipping_date", { mode: "string" }),
    collectionDate: date("collection_date", { mode: "string" }),
    shippingMethod: text("shipping_method", {
      enum: SHIPPING_METHODS,
    })
      .default("n/a")
      .notNull(),
    status: text("status", {
      enum: ORDER_STATUSES,
    })
      .default("Ordered")
      .notNull(),
    paid: boolean("paid").notNull().default(false),
    shippingFee: bigint("shipping_fee", { mode: "number" }).default(0).notNull(),
    taxes: bigint("taxes", { mode: "number" }).default(0).notNull(),
    duties: bigint("duties", { mode: "number" }).default(0).notNull(),
    tariffs: bigint("tariffs", { mode: "number" }).default(0).notNull(),
    miscFees: bigint("misc_fees", { mode: "number" }).default(0).notNull(),
    notes: text("notes").default("").notNull(),
    manualRank: integer("manual_rank"),
    boardPlace: decimal("board_place"),
    boardDatePlace: decimal("board_date_place"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("order_user_id_release_date_idx").on(t.userId, t.releaseDate),
    index("order_user_id_status_release_date_idx").on(t.userId, t.status, t.releaseDate),
    index("order_user_id_created_at_idx").on(t.userId, t.createdAt.desc()),
    check("order_release_date_precision_check", releasePrecisionIn(t.releaseDatePrecision)),
  ],
);

export const list = pgTable(
  "list",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").default("").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("list_user_id_position_created_at_id_idx").on(t.userId, t.position, t.createdAt, t.id),
  ],
);

export const listMember = pgTable(
  "list_member",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    listId: text("list_id")
      .notNull()
      .references(() => list.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    itemId: text("item_id").references(() => item.id, { onDelete: "cascade" }),
    collectionId: text("collection_id").references(() => collection.id, {
      onDelete: "cascade",
    }),
    orderId: text("order_id").references(() => order.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "list_member_exactly_one_target_check",
      sql`num_nonnulls(${t.itemId}, ${t.collectionId}, ${t.orderId}) = 1`,
    ),
    uniqueIndex("list_member_list_id_item_id_idx").on(t.listId, t.itemId),
    uniqueIndex("list_member_list_id_collection_id_idx").on(t.listId, t.collectionId),
    uniqueIndex("list_member_list_id_order_id_idx").on(t.listId, t.orderId),
    index("list_member_list_id_position_id_idx").on(t.listId, t.position, t.id),
    index("list_member_item_id_idx").on(t.itemId),
    index("list_member_collection_id_idx").on(t.collectionId),
    index("list_member_order_id_idx").on(t.orderId),
  ],
);

export const wishlistItem = pgTable(
  "wishlist_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("wishlist_item_user_id_item_id_idx").on(t.userId, t.itemId),
    index("wishlist_item_user_id_position_created_at_id_idx").on(
      t.userId,
      t.position,
      t.createdAt,
      t.id,
    ),
    index("wishlist_item_item_id_idx").on(t.itemId),
  ],
);

/** One Add commit's answer, written in the commit's own transaction, so it exists only if the commit does. */
export const addCommit = pgTable(
  "add_commit",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    commitId: uuid("commit_id").notNull(),
    bodyHash: text("body_hash").notNull(),
    answer: jsonb("answer").$type<AddCommitResponse>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  // Not a composite primary key: drizzle-kit 0.31.10 reads one's columns in no fixed order, so
  // push would drop and re-add it, and every Add commit fails while it is gone.
  (t) => [uniqueIndex("add_commit_user_id_commit_id_idx").on(t.userId, t.commitId)],
);

export const trash = pgTable(
  "trash",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id").notNull(),
    kind: text("kind", { enum: TRASH_KINDS }).notNull(),
    title: text("title").notNull(),
    orderId: text("order_id"),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").$type<unknown>().notNull(),
    /** Not `now()`, the transaction's start, since a delete that waits for another takes effect after it. */
    deletedAt: timestamp("deleted_at")
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index("trash_user_id_batch_id_idx").on(t.userId, t.batchId),
    index("trash_user_id_deleted_at_id_idx").on(t.userId, t.deletedAt.desc(), t.id),
  ],
);
