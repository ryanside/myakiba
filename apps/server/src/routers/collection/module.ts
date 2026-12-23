import { and, arrayContains, asc, eq, gte, ilike, inArray, lte, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import {
  advanceOrderReleaseDatesForCollectionItems,
  lockCollectionItemsAfterTheirOrders,
} from "@myakiba/db/order-release-date";
import {
  collection,
  entry_to_item,
  item,
  item_release,
  listMember,
  order,
} from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import type { CollectionItemEdit } from "@myakiba/contracts/collection/fields";
import type { FillItemsBody } from "@myakiba/contracts/collection/fill";
import type { OrderedCollection } from "@myakiba/contracts/collection/types";
import type { CollectionStatus } from "@myakiba/contracts/shared/types";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { Result } from "better-result";
import { command, paginate, query } from "@/domain/kernel";
import { ReleaseNotOfItem } from "@/lib/errors/release-not-of-item";
import { fillColumns } from "@/lib/fill-columns";
import { foundAll } from "@/lib/found-all";
import { reachedDates } from "@/lib/reached-dates";
import { guardedWrite } from "@/lib/owner-guard";
import { lockListMembers } from "@/lib/list-members";
import { directionOf, lockInManualOrder, planRankMove, writeRanks } from "@/lib/manual-rank";
import {
  asOrderedList,
  EVERY_MATCH,
  HEAD,
  inIdOrder,
  jsonRow,
  utcInstant,
} from "@/lib/ordered-list";
import { CollectionItemNotFound } from "./errors/collection-item-not-found";
import { CollectionItemTagsFull } from "./errors/collection-item-tags-full";
import { CollectionItemsNotFound } from "./errors/collection-items-not-found";
import { StatusNeedsOrder } from "./errors/status-needs-order";
import type { CollectionQuery } from "./model";
import { itemImageSql } from "@/lib/item-image-url";
import { itemIsPaid, itemOrderJoin, paidItemPrice } from "@/lib/order-money";
import { optionalReleaseDateOf } from "@/lib/release-date";

const withTimestampStrings = <T extends { readonly createdAt: Date; readonly updatedAt: Date }>(
  row: T,
) => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });

/** A Collection Item outside an Order has arrived, so only an Order Item is Ordered or Shipped. */
const statusFitsOrder = (status: CollectionStatus, orderId: string | null) =>
  status === "Owned" || orderId !== null;

/** A `CollectionItem` as the API sends it. */
const collectionItemRow = jsonRow(collection.id, {
  id: collection.id,
  orderId: collection.orderId,
  orderTitle: order.title,
  itemId: item.id,
  itemExternalId: item.externalId,
  itemTitle: item.title,
  itemImage: itemImageSql(),
  itemCategory: item.category,
  itemScale: item.scale,
  status: collection.status,
  count: collection.count,
  score: sql<string>`${collection.score}::text`,
  price: collection.price,
  shop: collection.shop,
  condition: collection.condition,
  orderDate: collection.orderDate,
  paymentDate: collection.paymentDate,
  shippingDate: collection.shippingDate,
  collectionDate: collection.collectionDate,
  shippingMethod: collection.shippingMethod,
  tags: collection.tags,
  notes: collection.notes,
  releaseId: collection.releaseId,
  releaseDate: optionalReleaseDateOf(item_release.date, item_release.datePrecision),
  releasePrice: item_release.price,
  releaseCurrency: item_release.priceCurrency,
  releaseBarcode: item_release.barcode,
  releaseType: item_release.type,
  createdAt: utcInstant(collection.createdAt),
  updatedAt: utcInstant(collection.updatedAt),
});

/** Collection Items, joined to what a `CollectionItem` shows of the Item, its release and Order. */
const collectionItemRows = (tx: ReadTx, fields: typeof collectionItemRow, where?: SQL) =>
  tx
    .select(fields)
    .from(collection)
    .innerJoin(item, eq(collection.itemId, item.id))
    .leftJoin(item_release, eq(collection.releaseId, item_release.id))
    .leftJoin(...itemOrderJoin)
    .where(where)
    .$dynamic();

/**
 * The same row, looked up by id once the sort has picked it. Carrying every match's data through
 * the sort takes 40% longer for 2,000 items.
 */
const firstRowsLookedUp = (tx: ReadTx): typeof collectionItemRow => ({
  id: collectionItemRow.id,
  head: sql<(typeof collectionItemRow)["head"]["_"]["type"]>`(
    SELECT found.head
    FROM (${collectionItemRows(tx, collectionItemRow)}) found(id, head)
    WHERE found.id = ${collection.id}
  )`,
});

export const Collection = {
  ids: query(
    { action: "collection.ids", failure: "Failed to get collection table" },
    async (scope, input: CollectionQuery) => {
      const filters = and(
        eq(collection.userId, scope.viewer.userId),
        eq(collection.status, "Owned"),
        input.shop ? inArray(collection.shop, input.shop) : undefined,
        input.paidMin === undefined ? undefined : gte(collection.price, input.paidMin),
        input.paidMax === undefined ? undefined : lte(collection.price, input.paidMax),
        input.payDateStart ? gte(collection.paymentDate, input.payDateStart) : undefined,
        input.payDateEnd ? lte(collection.paymentDate, input.payDateEnd) : undefined,
        input.shipDateStart ? gte(collection.shippingDate, input.shipDateStart) : undefined,
        input.shipDateEnd ? lte(collection.shippingDate, input.shipDateEnd) : undefined,
        input.colDateStart ? gte(collection.collectionDate, input.colDateStart) : undefined,
        input.colDateEnd ? lte(collection.collectionDate, input.colDateEnd) : undefined,
        input.shipMethod ? inArray(collection.shippingMethod, input.shipMethod) : undefined,
        input.category ? inArray(item.category, input.category) : undefined,
        input.scale ? inArray(item.scale, input.scale) : undefined,
        input.tags ? arrayContains(collection.tags, input.tags) : undefined,
        input.condition ? inArray(collection.condition, input.condition) : undefined,
        input.ids ? inArray(collection.id, input.ids) : undefined,
        input.relDateStart ? gte(item_release.date, input.relDateStart) : undefined,
        input.relDateEnd ? lte(item_release.date, input.relDateEnd) : undefined,
        input.relPriceMin === undefined ? undefined : gte(item_release.price, input.relPriceMin),
        input.relPriceMax === undefined ? undefined : lte(item_release.price, input.relPriceMax),
        input.relCurrency && input.relCurrency.length > 0
          ? inArray(item_release.priceCurrency, input.relCurrency)
          : undefined,
        input.entries && input.entries.length > 0
          ? inArray(
              item.id,
              scope.tx
                .select({ itemId: entry_to_item.itemId })
                .from(entry_to_item)
                .where(inArray(entry_to_item.entryId, input.entries)),
            )
          : undefined,
        input.search ? ilike(item.title, `%${input.search}%`) : undefined,
      );

      const page = await paginate(
        scope,
        { sort: input.sort, order: directionOf(input), ...EVERY_MATCH },
        {
          select: firstRowsLookedUp(scope.tx),
          first: HEAD,
          rows: (fields) => collectionItemRows(scope.tx, fields, filters),
          sortBy: {
            manual: collection.manualRank,
            itemTitle: item.title,
            itemCategory: item.category,
            itemScale: item.scale,
            status: collection.status,
            count: collection.count,
            score: collection.score,
            price: collection.price,
            shop: sql`LOWER(${collection.shop})`,
            orderDate: collection.orderDate,
            paymentDate: collection.paymentDate,
            shippingDate: collection.shippingDate,
            releaseDate: item_release.date,
            collectionDate: collection.collectionDate,
            createdAt: collection.createdAt,
          },
          tiebreak: [collection.createdAt, collection.id],
          totals: {
            totalValue: { sum: paidItemPrice },
            paidItemCount: { count: itemIsPaid },
            totalItemsThisMonth: {
              count: sql`${collection.collectionDate} >= date_trunc('month', CURRENT_DATE)::date`,
            },
          },
        },
      );

      const ordered: OrderedCollection = asOrderedList(page);
      scope.log.set({ collection: { resultCount: ordered.ids.length } });
      return Result.ok(ordered);
    },
  ),

  /** Any of the viewer's items, so a row whose edit takes it off the Collection page still reads. */
  rows: query(
    { action: "collection.rows", failure: "Failed to get collection table" },
    async (scope, { ids }: { readonly ids: readonly string[] }) => {
      const found = await collectionItemRows(
        scope.tx,
        collectionItemRow,
        and(eq(collection.userId, scope.viewer.userId), inArray(collection.id, ids)),
      );
      return Result.ok(inIdOrder(ids, found));
    },
  ),

  get: query(
    { action: "collection.get", failure: "Failed to get collection item" },
    async (scope, input: { readonly id: string }) => {
      scope.log.set({ collection: { id: input.id } });
      const [found] = await scope.tx
        .select({
          id: collection.id,
          orderId: collection.orderId,
          itemId: item.id,
          itemExternalId: item.externalId,
          itemTitle: item.title,
          itemImage: itemImageSql().as("item_image"),
          itemCategory: item.category,
          itemScale: item.scale,
          status: collection.status,
          count: collection.count,
          score: collection.score,
          price: collection.price,
          shop: collection.shop,
          orderDate: collection.orderDate,
          paymentDate: collection.paymentDate,
          shippingDate: collection.shippingDate,
          collectionDate: collection.collectionDate,
          shippingMethod: collection.shippingMethod,
          tags: collection.tags,
          notes: collection.notes,
          releaseId: collection.releaseId,
          releaseDate: optionalReleaseDateOf(item_release.date, item_release.datePrecision),
          releasePrice: item_release.price,
          releaseCurrency: item_release.priceCurrency,
          createdAt: collection.createdAt,
          updatedAt: collection.updatedAt,
        })
        .from(collection)
        .innerJoin(item, eq(collection.itemId, item.id))
        .leftJoin(item_release, eq(collection.releaseId, item_release.id))
        .where(and(eq(collection.userId, scope.viewer.userId), eq(collection.id, input.id)));
      if (!found) return Result.err(new CollectionItemNotFound());

      return Result.ok({
        collectionItem: {
          ...found,
          createdAt: found.createdAt.toISOString(),
          updatedAt: found.updatedAt.toISOString(),
        },
      });
    },
  ),

  update: command(
    { action: "collection.update", failure: "Failed to update collection item" },
    async (
      scope,
      input: {
        readonly id: string;
        readonly edit: CollectionItemEdit;
        readonly today: string;
      },
    ) => {
      scope.log.set({ collection: { id: input.id } });
      const selected = and(eq(collection.userId, scope.viewer.userId), eq(collection.id, input.id));
      await lockCollectionItemsAfterTheirOrders(scope.tx, selected);
      const [existing] = await scope.tx
        .select({
          itemId: collection.itemId,
          orderId: collection.orderId,
          releaseId: collection.releaseId,
        })
        .from(collection)
        .where(selected)
        .for("no key update");
      if (!existing) return Result.err(new CollectionItemNotFound());
      const { status, releaseId = null } = input.edit;
      if (status !== undefined && !statusFitsOrder(status, existing.orderId)) {
        return Result.err(new StatusNeedsOrder());
      }
      if (releaseId !== null) {
        const [release] = await scope.tx
          .select({ id: item_release.id })
          .from(item_release)
          .innerJoin(item, eq(item.id, item_release.itemId))
          .where(
            and(
              eq(item.ownerId, scope.viewer.userId),
              eq(item_release.id, releaseId),
              eq(item_release.itemId, existing.itemId),
            ),
          );
        if (!release) return Result.err(new ReleaseNotOfItem());
      }

      const written = await guardedWrite(
        scope.tx
          .update(collection)
          .set({
            ...input.edit,
            ...reachedDates(collection, input.edit, input.today),
            updatedAt: new Date(),
          })
          .where(selected)
          .returning(),
        { collection_release_of_item: () => new ReleaseNotOfItem() },
      );
      if (written.isErr()) return written;
      const updated = written.value;

      if (releaseId !== null && releaseId !== existing.releaseId) {
        await advanceOrderReleaseDatesForCollectionItems(
          scope.tx,
          updated.map(({ id }) => id),
        );
      }

      const [update] = updated;
      return Result.ok({ update: update && withTimestampStrings(update) });
    },
  ),

  /**
   * Writes one field to every listed Collection Item, or to none, and a status fill also dates
   * each row it moves. It locks the rows in id order, as Orders.fill locks its Order Items after
   * their Orders, so overlapping fills wait instead of deadlocking.
   */
  fill: command(
    { action: "collection.fill", failure: "Failed to fill collection items" },
    async (scope, input: FillItemsBody & { readonly today: string }) => {
      scope.log.set({ collection: { fill: input.fill.field, itemCount: input.ids.length } });
      const selected = and(
        eq(collection.userId, scope.viewer.userId),
        inArray(collection.id, input.ids),
      );
      const columns = fillColumns(input.fill);
      const locked = await scope.tx
        .select({
          orderId: collection.orderId,
          tagCount:
            columns.tags === undefined ? sql<number>`0` : sql<number>`cardinality(${columns.tags})`,
        })
        .from(collection)
        .where(selected)
        .orderBy(asc(collection.id))
        .for("no key update");
      if (!foundAll(input.ids, locked.length)) return Result.err(new CollectionItemsNotFound());
      if (locked.some(({ tagCount }) => tagCount > WRITE_LIMITS.tags)) {
        return Result.err(new CollectionItemTagsFull());
      }
      const { status } = columns;
      if (status !== undefined && locked.some(({ orderId }) => !statusFitsOrder(status, orderId))) {
        return Result.err(new StatusNeedsOrder());
      }

      await scope.tx
        .update(collection)
        .set({
          ...columns,
          ...reachedDates(collection, columns, input.today),
          updatedAt: new Date(),
        })
        .where(selected);
      return Result.ok("Collection items filled successfully" as const);
    },
  ),

  /** Places Owned Collection Items in Manual Order. It locks every one, since a move can renumber any. */
  move: command(
    { action: "collection.move", failure: "Failed to move collection items" },
    async (scope, input: PositionOrderInput) => {
      scope.log.set({ collection: { movedCount: input.movedIds.length } });
      const rows = await lockInManualOrder(scope.tx, {
        id: collection.id,
        rank: collection.manualRank,
        createdAt: collection.createdAt,
        where: and(eq(collection.userId, scope.viewer.userId), eq(collection.status, "Owned")),
      });
      const plan = planRankMove(rows, input);
      if (plan.kind === "not_found") return Result.err(new CollectionItemsNotFound());

      await writeRanks(scope.tx, collection.manualRank, plan.updates);
      return Result.ok("Collection items moved" as const);
    },
  ),

  remove: command(
    { action: "collection.delete", failure: "Failed to delete collection item" },
    async (scope, input: { readonly id: string }) => {
      scope.log.set({ collection: { id: input.id } });
      const selected = and(eq(collection.userId, scope.viewer.userId), eq(collection.id, input.id));
      await scope.tx.select({ id: collection.id }).from(collection).where(selected).for("update");
      await lockListMembers(
        scope.tx,
        and(eq(listMember.userId, scope.viewer.userId), eq(listMember.collectionId, input.id)),
      );
      const [deleted] = await scope.tx.delete(collection).where(selected).returning();
      if (!deleted) return Result.err(new CollectionItemNotFound());

      return Result.ok({ deleted: withTimestampStrings(deleted) });
    },
  ),

  removeMany: command(
    { action: "collection.bulkDelete", failure: "Failed to delete collection item(s)" },
    async (scope, input: { readonly ids: string[] }) => {
      scope.log.set({ collection: { itemCount: input.ids.length } });
      const selected = and(
        eq(collection.userId, scope.viewer.userId),
        inArray(collection.id, input.ids),
      );
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(selected)
        .orderBy(asc(collection.id))
        .for("update");
      await lockListMembers(
        scope.tx,
        and(
          eq(listMember.userId, scope.viewer.userId),
          inArray(listMember.collectionId, input.ids),
        ),
      );
      const deleted = await scope.tx.delete(collection).where(selected).returning();
      if (deleted.length === 0 || deleted.length < new Set(input.ids).size) {
        return Result.err(new CollectionItemsNotFound());
      }

      return Result.ok("Collection item(s) deleted successfully" as const);
    },
  ),
};
