import {
  and,
  asc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { advanceReleaseDatesOfLockedOrders } from "@myakiba/db/order-release-date";
import { collection, item, item_release, listMember, order } from "@myakiba/db/schema/figure";
import type { ReadTx, Tx } from "@myakiba/db/tx";
import type {
  BoardMove,
  CascadeOptions,
  NewOrder,
  OrderEdit,
  OrderItemIdsQuery,
  OrderItemsQuery,
} from "@myakiba/contracts/orders/schema";
import type { FillOrdersBody } from "@myakiba/contracts/orders/fill";
import type { OrderItem, OrderedOrders } from "@myakiba/contracts/orders/types";
import type { OrderedList } from "@myakiba/contracts/shared/ordered-list";
import type { Page } from "@myakiba/contracts/shared/pagination";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { Deleted } from "@myakiba/contracts/trash/schema";
import { findBoardGap, placeOnBoard } from "@/lib/board-order";
import { commitOnce } from "@/lib/commit-record";
import { fillColumns } from "@/lib/fill-columns";
import type { CascadeColumns } from "@/lib/fill-columns";
import { foundAll } from "@/lib/found-all";
import { lockListMembers } from "@/lib/list-members";
import { lockItems } from "@/lib/lock-items";
import { directionOf, lockInManualOrder, planRankMove, writeRanks } from "@/lib/manual-rank";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { reachedDates, repeatsBlankDate } from "@/lib/reached-dates";
import { Result, panic } from "better-result";
import { command, paginate, query } from "@/domain/kernel";
import type { Viewer } from "@/domain/viewer";
import { OrderItemNotFound } from "./errors/order-item-not-found";
import { OrderItemsNotFound } from "./errors/order-items-not-found";
import { OrderNotFound } from "./errors/order-not-found";
import { SomeOrderItemsNotFound } from "./errors/some-order-items-not-found";
import { SomeOrdersNotFound } from "./errors/some-orders-not-found";
import { TooManyOrderItems } from "./errors/too-many-order-items";
import type { OrdersQuery } from "./model";
import { isAnyOf } from "@/lib/is-any-of";
import { itemImageSql } from "@/lib/item-image-url";
import {
  asOrderedList,
  EVERY_MATCH,
  HEAD,
  inIdOrder,
  jsonRow,
  rowsOf,
  utcInstant,
} from "@/lib/ordered-list";
import { orderDraft } from "./order-draft";
import {
  itemIsPaid,
  itemOrderJoin,
  orderItemsJoin,
  orderPaidItemCount,
  orderSpend,
  orderTotal,
  orderUnpaidCosts,
} from "@/lib/order-money";
import { realizedOrderDate } from "@/lib/realized-date";
import {
  optionalReleaseDateOf,
  overdueFromOf,
  releaseDateOf,
  withOrderReleaseColumns,
} from "@/lib/release-date";
import { containing } from "@/lib/searched-text";
import { collectionColumns, orderColumns } from "@/lib/trash/snapshot";
import type { TrashRecord } from "@/lib/trash/snapshot";
import {
  deletedItems,
  lockItemsForTrash,
  lockTrashOfOrders,
  moveToTrash,
  repointTrash,
} from "@/lib/trash/trash";
import { ownItem } from "@/lib/owned-item";

const itemCount = sql<number>`COUNT(${collection.id})`.mapWith(Number);

function listFilters(userId: string, filters: OrdersQuery): SQL | undefined {
  return and(
    eq(order.userId, userId),
    filters.search ? ilike(order.title, containing(filters.search)) : undefined,
    filters.shop ? inArray(order.shop, filters.shop) : undefined,
    filters.releaseDateStart ? gte(order.releaseDate, filters.releaseDateStart) : undefined,
    filters.releaseDateEnd ? lte(order.releaseDate, filters.releaseDateEnd) : undefined,
    filters.shipMethod ? inArray(order.shippingMethod, filters.shipMethod) : undefined,
    filters.orderDateStart ? gte(order.orderDate, filters.orderDateStart) : undefined,
    filters.orderDateEnd ? lte(order.orderDate, filters.orderDateEnd) : undefined,
    filters.payDateStart ? gte(order.paymentDate, filters.payDateStart) : undefined,
    filters.payDateEnd ? lte(order.paymentDate, filters.payDateEnd) : undefined,
    filters.expenseDateStart ? gte(realizedOrderDate, filters.expenseDateStart) : undefined,
    filters.expenseDateEnd ? lte(realizedOrderDate, filters.expenseDateEnd) : undefined,
    filters.undated ? isNull(realizedOrderDate) : undefined,
    filters.shipDateStart ? gte(order.shippingDate, filters.shipDateStart) : undefined,
    filters.shipDateEnd ? lte(order.shippingDate, filters.shipDateEnd) : undefined,
    filters.colDateStart ? gte(order.collectionDate, filters.colDateStart) : undefined,
    filters.colDateEnd ? lte(order.collectionDate, filters.colDateEnd) : undefined,
    filters.status ? inArray(order.status, filters.status) : undefined,
    filters.paid === undefined ? undefined : eq(order.paid, filters.paid),
    filters.overdue && filters.today
      ? and(
          eq(order.status, "Ordered"),
          lte(overdueFromOf(order.releaseDate, order.releaseDatePrecision), filters.today),
        )
      : undefined,
    filters.shippingFeeMin === undefined
      ? undefined
      : gte(order.shippingFee, filters.shippingFeeMin),
    filters.shippingFeeMax === undefined
      ? undefined
      : lte(order.shippingFee, filters.shippingFeeMax),
  );
}

const orderRow = jsonRow(order.id, {
  orderId: order.id,
  title: order.title,
  shop: order.shop,
  releaseDate: optionalReleaseDateOf(order.releaseDate, order.releaseDatePrecision),
  shippingMethod: order.shippingMethod,
  orderDate: order.orderDate,
  paymentDate: order.paymentDate,
  shippingDate: order.shippingDate,
  collectionDate: order.collectionDate,
  status: order.status,
  paid: order.paid,
  total: orderTotal,
  shippingFee: order.shippingFee,
  taxes: order.taxes,
  duties: order.duties,
  tariffs: order.tariffs,
  miscFees: order.miscFees,
  notes: order.notes,
  itemCount,
  images: sql<string[]>`(${orderPreviewImagesSql})[1:4]`,
  createdAt: utcInstant(order.createdAt),
  updatedAt: utcInstant(order.updatedAt),
});

const orderItemRow = jsonRow(collection.id, {
  id: collection.id,
  orderId: collection.orderId,
  itemId: item.id,
  itemExternalId: item.externalId,
  releaseId: collection.releaseId,
  status: collection.status,
  itemTitle: item.title,
  itemImage: itemImageSql(),
  itemCategory: item.category,
  price: collection.price,
  count: collection.count,
  shop: collection.shop,
  score: sql<string>`${collection.score}::text`,
  orderDate: collection.orderDate,
  paymentDate: collection.paymentDate,
  shippingDate: collection.shippingDate,
  collectionDate: collection.collectionDate,
  shippingMethod: collection.shippingMethod,
  releaseDate: optionalReleaseDateOf(item_release.date, item_release.datePrecision),
  releaseType: item_release.type,
  releasePrice: item_release.price,
  releaseCurrency: item_release.priceCurrency,
  condition: collection.condition,
  tags: collection.tags,
  notes: collection.notes,
});

const orderItemSortBy = {
  title: item.title,
  orderDate: collection.orderDate,
  releaseDate: item_release.date,
  count: collection.count,
  price: collection.price,
  status: collection.status,
  createdAt: collection.createdAt,
  manual: collection.orderRank,
};
const orderItemTiebreak = [collection.createdAt, collection.id] as const;

async function ordersById(tx: ReadTx, userId: string, ids: readonly string[]) {
  const found = await tx
    .select(orderRow)
    .from(order)
    .leftJoin(...orderItemsJoin)
    .where(and(eq(order.userId, userId), inArray(order.id, ids)))
    .groupBy(order.id);
  return inIdOrder(ids, found);
}

const orderItemRows = (
  { pool, viewer }: { readonly pool: ReadTx; readonly viewer: Viewer },
  orderId: string,
  fields: typeof orderItemRow,
  among?: SQL,
) =>
  pool
    .select(fields)
    .from(collection)
    .innerJoin(item, ownItem)
    .leftJoin(item_release, eq(collection.releaseId, item_release.id))
    .where(and(eq(collection.userId, viewer.userId), eq(collection.orderId, orderId), among))
    .$dynamic();

const statusLast = (a: string, b: string) => Number(a === "status") - Number(b === "status");

async function cascadeToItems(
  tx: Tx,
  userId: string,
  orderIds: readonly string[],
  columns: CascadeColumns,
  today: string,
): Promise<void> {
  await tx
    .update(collection)
    .set({ ...columns, ...reachedDates(collection, columns, today) })
    .where(and(eq(collection.userId, userId), inArray(collection.orderId, orderIds)));
}

function lockOrdersToDelete(tx: Tx, userId: string, orderIds: readonly string[]) {
  return tx
    .select(orderColumns)
    .from(order)
    .where(and(eq(order.userId, userId), isAnyOf(order.id, orderIds)))
    .orderBy(asc(order.id))
    .for("update");
}

function membersOfDoomedItems(tx: Tx, userId: string, selected: SQL | undefined) {
  return and(
    eq(listMember.userId, userId),
    inArray(
      listMember.collectionId,
      tx
        .select({ id: collection.id })
        .from(collection)
        .where(and(selected, ne(collection.status, "Owned"))),
    ),
  );
}

async function removeItems(
  tx: Tx,
  userId: string,
  collectionIds: readonly string[],
  orderId?: string,
): Promise<Deleted | undefined> {
  const selected = and(
    eq(collection.userId, userId),
    isAnyOf(collection.id, collectionIds),
    orderId === undefined ? isNotNull(collection.orderId) : eq(collection.orderId, orderId),
  );

  const [items, members] = await Promise.all([
    lockItemsForTrash(tx, selected),
    lockListMembers(tx, membersOfDoomedItems(tx, userId, selected)),
  ]);
  if (!foundAll(collectionIds, items.length)) return undefined;
  const detached = items.flatMap(({ row, title }): TrashRecord[] =>
    row.status === "Owned" && row.orderId !== null
      ? [
          {
            kind: "detachedItem",
            title,
            orderId: row.orderId,
            snapshot: { id: row.id, orderId: row.orderId, orderRank: row.orderRank },
          },
        ]
      : [],
  );
  const deleted = items.filter(({ row }) => row.status !== "Owned");
  return moveToTrash(tx, userId, {
    records: [...detached, ...deletedItems(deleted, members)],
    deletes: [
      tx.delete(collection).where(and(selected, ne(collection.status, "Owned"))),
      tx
        .update(collection)
        .set({ orderId: null })
        .where(and(selected, eq(collection.status, "Owned"))),
    ],
  });
}

type SplitInput = { readonly collectionIds: string[]; readonly newOrder: NewOrder };

async function splitOrder(
  tx: Tx,
  userId: string,
  { collectionIds, newOrder }: SplitInput,
): Promise<Result<{ readonly orderId: string }, OrderItemsNotFound>> {
  const items = and(eq(collection.userId, userId), inArray(collection.id, collectionIds));
  const locked = await lockItems(tx, items);
  if (!foundAll(collectionIds, locked.length)) return Result.err(new OrderItemsNotFound());
  const [inserted] = await tx
    .insert(order)
    .values({ userId, ...withOrderReleaseColumns(newOrder) })
    .returning();
  if (!inserted)
    panic(
      "Inserting the split order returned no row, so orders.split has no order to move items into",
    );

  await tx.update(collection).set({ orderId: inserted.id, orderRank: null }).where(items);
  await advanceReleaseDatesOfLockedOrders(tx, collectionIds);
  return Result.ok({ orderId: inserted.id });
}

type OrderEditInput = {
  readonly orderId: string;
  readonly order: OrderEdit;
  readonly cascadeOptions: CascadeOptions;
  readonly today: string;
};

async function cascadeToMatchingItems(
  tx: Tx,
  userId: string,
  { orderId, order: edit, today }: OrderEditInput,
  before: Pick<typeof order.$inferSelect, CascadeOptions[number]>,
  fields: CascadeOptions,
): Promise<void> {
  const items = and(eq(collection.userId, userId), eq(collection.orderId, orderId));
  await lockItems(tx, items);
  for (const field of fields) {
    const old = before[field];
    const copied = Object.fromEntries([[field, edit[field]]]);
    await tx
      .update(collection)
      .set({ ...copied, ...reachedDates(collection, copied, today) })
      .where(and(items, old === null ? isNull(collection[field]) : eq(collection[field], old)));
  }
}

async function editOrder(
  tx: Tx,
  userId: string,
  input: OrderEditInput,
): Promise<Result<void, OrderNotFound>> {
  const selected = and(eq(order.userId, userId), eq(order.id, input.orderId));
  const [before] = await tx.select().from(order).where(selected).for("no key update");
  if (!before) return Result.err(new OrderNotFound());

  await tx
    .update(order)
    .set({
      ...withOrderReleaseColumns(input.order),
      ...reachedDates(order, input.order, input.today),
      updatedAt: new Date(),
    })
    .where(selected);

  const changed = [...new Set(input.cascadeOptions)]
    .filter((field) => input.order[field] !== undefined && input.order[field] !== before[field])
    .filter((field) => !repeatsBlankDate(field, input.order, before))
    .toSorted(statusLast);
  if (changed.length > 0) await cascadeToMatchingItems(tx, userId, input, before, changed);
  return Result.ok();
}

export const Orders = {
  ids: query(
    { action: "orders.ids", internalErrorMessage: "Failed to get orders" },
    async (scope, input: OrdersQuery) => {
      const userId = scope.viewer.userId;
      const rows = (fields: typeof orderRow) =>
        scope.pool
          .select(fields)
          .from(order)
          .leftJoin(...orderItemsJoin)
          .where(listFilters(userId, input))
          .groupBy(order.id)
          .having(
            and(
              input.totalMin === undefined ? undefined : sql`${orderTotal} >= ${input.totalMin}`,
              input.totalMax === undefined ? undefined : sql`${orderTotal} <= ${input.totalMax}`,
              input.paidItemsMin === undefined
                ? undefined
                : sql`${orderPaidItemCount} >= ${input.paidItemsMin}`,
            ),
          )
          .$dynamic();

      const page = await paginate(
        { sort: input.sort, order: directionOf(input), ...EVERY_MATCH },
        {
          select: orderRow,
          onlyOnFirst: HEAD,
          rows,
          sortBy: {
            manual: order.manualRank,
            title: order.title,
            shop: sql`LOWER(${order.shop})`,
            orderDate: order.orderDate,
            paymentDate: order.paymentDate,
            shippingDate: order.shippingDate,
            collectionDate: order.collectionDate,
            releaseDate: order.releaseDate,
            shippingMethod: order.shippingMethod,
            total: orderTotal,
            shippingFee: order.shippingFee,
            taxes: order.taxes,
            duties: order.duties,
            tariffs: order.tariffs,
            miscFees: order.miscFees,
            status: order.status,
            paid: order.paid,
            itemCount,
            createdAt: order.createdAt,
          },
          tiebreak: [order.createdAt, order.id],
          totals: {
            totalSpent: { sum: orderSpend },
            activeOrders: { count: ne(order.status, "Owned") },
            unpaidCosts: { sum: orderUnpaidCosts },
          },
        },
      );

      const ordered: OrderedOrders = asOrderedList(page);
      scope.log.set({ orders: { resultCount: ordered.ids.length } });
      return Result.ok(ordered);
    },
  ),

  rows: query(
    { action: "orders.rows", internalErrorMessage: "Failed to get orders" },
    async (scope, { ids }: { readonly ids: readonly string[] }) =>
      Result.ok(await ordersById(scope.pool, scope.viewer.userId, ids)),
  ),

  get: query(
    { action: "orders.get", internalErrorMessage: "Failed to get order" },
    async (scope, input: { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const [found] = await ordersById(scope.pool, scope.viewer.userId, [input.orderId]);
      return found ? Result.ok(found) : Result.err(new OrderNotFound());
    },
  ),

  items: query(
    { action: "orders.items", internalErrorMessage: "Failed to get order items" },
    async (scope, input: OrderItemsQuery & { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const { items, totalCount } = await paginate(
        { ...input, order: directionOf(input) },
        {
          select: orderItemRow,
          rows: (fields) => orderItemRows(scope, input.orderId, fields),
          sortBy: orderItemSortBy,
          tiebreak: orderItemTiebreak,
        },
      );
      scope.log.set({ orders: { itemCount: items.length } });
      const page: Page<OrderItem> = { items: rowsOf(items), totalCount };
      return Result.ok(page);
    },
  ),

  itemIds: query(
    { action: "orders.item_ids", internalErrorMessage: "Failed to get order items" },
    async (scope, { orderId, ...sorting }: OrderItemIdsQuery & { readonly orderId: string }) => {
      scope.log.set({ order: { id: orderId } });
      const page = await paginate(
        { sort: sorting.sort, order: directionOf(sorting), ...EVERY_MATCH },
        {
          select: orderItemRow,
          onlyOnFirst: HEAD,
          rows: (fields) => orderItemRows(scope, orderId, fields),
          sortBy: orderItemSortBy,
          tiebreak: orderItemTiebreak,
        },
      );
      const ordered: OrderedList<OrderItem> = asOrderedList(page);
      scope.log.set({ orders: { itemCount: ordered.ids.length } });
      return Result.ok(ordered);
    },
  ),

  itemRows: query(
    { action: "orders.item_rows", internalErrorMessage: "Failed to get order items" },
    async (scope, input: { readonly orderId: string; readonly ids: readonly string[] }) => {
      scope.log.set({ order: { id: input.orderId } });
      const found = await orderItemRows(
        scope,
        input.orderId,
        orderItemRow,
        inArray(collection.id, input.ids),
      );
      return Result.ok(inIdOrder(input.ids, found));
    },
  ),

  itemReleases: query(
    { action: "orders.item_releases", internalErrorMessage: "Failed to get order item releases" },
    async (scope, input: { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const releases = await scope.pool
        .select({
          releaseDate: releaseDateOf(item_release.date, item_release.datePrecision),
          itemImage: itemImageSql().as("item_image"),
        })
        .from(collection)
        .innerJoin(item, ownItem)
        .innerJoin(item_release, eq(collection.releaseId, item_release.id))
        .where(
          and(eq(collection.userId, scope.viewer.userId), eq(collection.orderId, input.orderId)),
        )
        .orderBy(asc(item_release.date), asc(item.title), asc(collection.id));
      scope.log.set({ orders: { releaseCount: releases.length } });
      return Result.ok(releases);
    },
  ),

  mergeDraft: query(
    { action: "orders.merge_draft", internalErrorMessage: "Couldn't load the orders to merge." },
    async (scope, input: { readonly orderIds: string[] }) => {
      scope.log.set({ draft: { orderCount: input.orderIds.length } });
      const sources = await scope.pool
        .select({
          shop: order.shop,
          status: order.status,
          paid: order.paid,
          orderDate: order.orderDate,
          releaseDate: optionalReleaseDateOf(order.releaseDate, order.releaseDatePrecision),
          paymentDate: order.paymentDate,
          shippingDate: order.shippingDate,
          collectionDate: order.collectionDate,
          shippingMethod: order.shippingMethod,
          shippingFee: order.shippingFee,
          taxes: order.taxes,
          duties: order.duties,
          tariffs: order.tariffs,
          miscFees: order.miscFees,
          notes: order.notes,
        })
        .from(order)
        .where(and(eq(order.userId, scope.viewer.userId), inArray(order.id, input.orderIds)))
        .orderBy(asc(order.createdAt), asc(order.id));
      if (!foundAll(input.orderIds, sources.length)) return Result.err(new SomeOrdersNotFound());
      return Result.ok(orderDraft(sources));
    },
  ),

  newOrderDraft: query(
    { action: "orders.new_order_draft", internalErrorMessage: "Couldn't load the selected items." },
    async (scope, input: { readonly collectionIds: string[] }) => {
      scope.log.set({ draft: { itemCount: input.collectionIds.length } });
      const items = await scope.pool
        .select({
          shop: collection.shop,
          status: collection.status,
          paid: sql<boolean>`${itemIsPaid}`,
          orderDate: collection.orderDate,
          releaseDate: optionalReleaseDateOf(item_release.date, item_release.datePrecision),
          paymentDate: collection.paymentDate,
          shippingDate: collection.shippingDate,
          collectionDate: collection.collectionDate,
          shippingMethod: collection.shippingMethod,
        })
        .from(collection)
        .leftJoin(...itemOrderJoin)
        .leftJoin(item_release, eq(collection.releaseId, item_release.id))
        .where(
          and(
            eq(collection.userId, scope.viewer.userId),
            inArray(collection.id, input.collectionIds),
          ),
        );
      if (!foundAll(input.collectionIds, items.length)) return Result.err(new OrderItemsNotFound());
      const noFees = { shippingFee: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0, notes: "" };
      return Result.ok(orderDraft(items.map((source) => ({ ...source, ...noFees }))));
    },
  ),

  merge: command(
    { action: "orders.merge", internalErrorMessage: "Failed to merge orders" },
    async (
      scope,
      input: {
        readonly orderIds: string[];
        readonly newOrder: NewOrder;
      },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({ merge: { orderCount: input.orderIds.length } });
      const items = and(eq(collection.userId, userId), inArray(collection.orderId, input.orderIds));
      const locked = await lockTrashOfOrders(scope.tx, userId, input.orderIds, async () => {
        const orders = await lockOrdersToDelete(scope.tx, userId, input.orderIds);
        if (!foundAll(input.orderIds, orders.length)) return false;
        await lockItems(scope.tx, items);
        return true;
      });
      if (!locked) return Result.err(new SomeOrdersNotFound());
      await lockListMembers(
        scope.tx,
        and(eq(listMember.userId, userId), inArray(listMember.orderId, input.orderIds)),
      );
      const [inserted] = await scope.tx
        .insert(order)
        .values({ userId, ...withOrderReleaseColumns(input.newOrder) })
        .returning();
      if (!inserted)
        panic(
          "Inserting the merged order returned no row, so orders.merge has no order to move items into",
        );

      const moved = await scope.tx
        .update(collection)
        .set({ orderId: inserted.id, orderRank: null })
        .where(items)
        .returning({ id: collection.id });
      await repointTrash(scope.tx, userId, input.orderIds, inserted.id);

      await advanceReleaseDatesOfLockedOrders(
        scope.tx,
        moved.map(({ id }) => id),
      );

      await scope.tx
        .delete(order)
        .where(and(eq(order.userId, userId), inArray(order.id, input.orderIds)));
      return Result.ok("Orders merged successfully" as const);
    },
  ),

  split: command(
    { action: "orders.split", internalErrorMessage: "Failed to split orders" },
    async (scope, { commitId, ...choices }: SplitInput & { readonly commitId?: string }) => {
      const userId = scope.viewer.userId;
      scope.log.set({ split: { itemCount: choices.collectionIds.length } });
      const once = await commitOnce(
        scope.tx,
        { userId, commitId, operation: "orders.split", choices },
        () => splitOrder(scope.tx, userId, choices),
        async ({ orderId }) => {
          const split = and(
            eq(collection.userId, userId),
            eq(collection.orderId, orderId),
            inArray(collection.id, choices.collectionIds),
          );
          const stillThere = await scope.tx.$count(collection, split);
          return stillThere > 0;
        },
      );
      if (once.isErr()) return once;
      scope.log.set({ split: { repeated: once.value.repeated } });
      return Result.ok("Items split successfully" as const);
    },
  ),

  moveItems: command(
    { action: "orders.move_items", internalErrorMessage: "Failed to move items" },
    async (
      scope,
      input: {
        readonly targetOrderId: string;
        readonly collectionIds: string[];
        readonly orderIds?: string[];
      },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({
        move: {
          itemCount: input.collectionIds.length,
          sourceOrderCount: input.orderIds?.length ?? 0,
        },
      });
      const [target] = await scope.tx
        .select({ id: order.id })
        .from(order)
        .where(and(eq(order.id, input.targetOrderId), eq(order.userId, userId)))
        .limit(1)
        .for("no key update");
      if (!target) return Result.err(new OrderNotFound());

      const movable = and(
        eq(collection.userId, userId),
        inArray(collection.id, input.collectionIds),
        input.orderIds && input.orderIds.length > 0
          ? or(
              inArray(collection.orderId, [...input.orderIds, input.targetOrderId]),
              isNull(collection.orderId),
            )
          : undefined,
      );
      const locked = await lockItems(scope.tx, movable);
      if (!foundAll(input.collectionIds, locked.length)) {
        return Result.err(new OrderItemsNotFound());
      }
      await scope.tx
        .update(collection)
        .set({
          orderId: input.targetOrderId,
          orderRank: sql`CASE WHEN ${collection.orderId} = ${input.targetOrderId} THEN ${collection.orderRank} END`,
        })
        .where(movable);
      await advanceReleaseDatesOfLockedOrders(scope.tx, input.collectionIds);
      return Result.ok("Items moved successfully" as const);
    },
  ),

  move: command(
    { action: "orders.move", internalErrorMessage: "Failed to move orders" },
    async (scope, input: PositionOrderInput) => {
      scope.log.set({ orders: { movedCount: input.movedIds.length } });
      const rows = await lockInManualOrder(scope.tx, {
        id: order.id,
        rank: order.manualRank,
        createdAt: order.createdAt,
        where: eq(order.userId, scope.viewer.userId),
      });
      const plan = planRankMove(rows, input);
      if (plan.kind === "not_found") return Result.err(new SomeOrdersNotFound());

      await writeRanks(scope.tx, order.manualRank, plan.updates);
      return Result.ok("Orders moved" as const);
    },
  ),

  moveOrderItems: command(
    { action: "orders.move_order_items", internalErrorMessage: "Failed to move order items" },
    async (scope, { orderId, ...move }: PositionOrderInput & { readonly orderId: string }) => {
      const userId = scope.viewer.userId;
      scope.log.set({ order: { id: orderId }, orders: { movedCount: move.movedIds.length } });
      const [found] = await scope.tx
        .select({ id: order.id })
        .from(order)
        .where(and(eq(order.userId, userId), eq(order.id, orderId)))
        .for("no key update");
      if (!found) return Result.err(new OrderNotFound());

      const rows = await lockInManualOrder(scope.tx, {
        id: collection.id,
        rank: collection.orderRank,
        createdAt: collection.createdAt,
        where: and(eq(collection.userId, userId), eq(collection.orderId, orderId)),
      });
      const plan = planRankMove(rows, move);
      if (plan.kind === "not_found") return Result.err(new OrderItemsNotFound());

      await writeRanks(scope.tx, collection.orderRank, plan.updates);
      return Result.ok("Order items moved" as const);
    },
  ),

  update: command(
    { action: "orders.update", internalErrorMessage: "Failed to update order" },
    async (scope, input: OrderEditInput) => {
      scope.log.set({ order: { id: input.orderId } });
      const edited = await editOrder(scope.tx, scope.viewer.userId, input);
      return edited.map(() => "Order updated successfully" as const);
    },
  ),

  moveOnBoard: command(
    { action: "orders.move_on_board", internalErrorMessage: "Failed to move order" },
    async (
      scope,
      {
        orderId,
        status: droppedIn,
        today,
        ...beside
      }: BoardMove & { readonly orderId: string; readonly today: string },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({ order: { id: orderId } });
      const [card] = await scope.tx
        .select({ status: order.status })
        .from(order)
        .where(and(eq(order.id, orderId), eq(order.userId, userId)))
        .for("no key update");
      if (!card) return Result.err(new OrderNotFound());
      const status = droppedIn ?? card.status;
      const gap = await findBoardGap(scope.tx, userId, { orderId, status, ...beside });
      if (!gap) return Result.err(new SomeOrdersNotFound());

      if (status !== card.status) {
        const edited = await editOrder(scope.tx, userId, {
          orderId,
          order: { status },
          cascadeOptions: ["status"],
          today,
        });
        if (edited.isErr()) return edited;
      }
      await placeOnBoard(scope.tx, orderId, gap);
      return Result.ok("Order moved" as const);
    },
  ),

  fill: command(
    { action: "orders.fill", internalErrorMessage: "Failed to fill orders" },
    async (scope, input: FillOrdersBody & { readonly today: string }) => {
      const userId = scope.viewer.userId;
      scope.log.set({ orders: { fill: input.fill.field, orderCount: input.orderIds.length } });
      const selected = and(eq(order.userId, userId), inArray(order.id, input.orderIds));
      const lockedOrders = await scope.tx
        .select({ id: order.id })
        .from(order)
        .where(selected)
        .orderBy(asc(order.id))
        .for("no key update");
      if (!foundAll(input.orderIds, lockedOrders.length)) {
        return Result.err(new SomeOrdersNotFound());
      }
      if (input.fill.field === "paid") {
        const paid = { paid: input.fill.value };
        await scope.tx
          .update(order)
          .set({ ...paid, ...reachedDates(order, paid, input.today), updatedAt: new Date() })
          .where(selected);
        return Result.ok("Orders filled successfully" as const);
      }
      await lockItems(
        scope.tx,
        and(eq(collection.userId, userId), inArray(collection.orderId, input.orderIds)),
      );

      const columns = fillColumns(input.fill);
      await scope.tx
        .update(order)
        .set({ ...columns, ...reachedDates(order, columns, input.today), updatedAt: new Date() })
        .where(selected);
      await cascadeToItems(scope.tx, userId, input.orderIds, columns, input.today);
      return Result.ok("Orders filled successfully" as const);
    },
  ),

  remove: command(
    { action: "orders.delete_many", internalErrorMessage: "Failed to delete orders" },
    async (scope, input: { readonly orderIds: string[] }) => {
      const userId = scope.viewer.userId;
      scope.log.set({ delete: { orderCount: input.orderIds.length } });
      const inOrders = and(
        eq(collection.userId, userId),
        isAnyOf(collection.orderId, input.orderIds),
      );
      const orders = await lockOrdersToDelete(scope.tx, userId, input.orderIds);
      if (!foundAll(input.orderIds, orders.length)) return Result.err(new SomeOrdersNotFound());
      if ((await scope.tx.$count(collection, inOrders)) > WRITE_LIMITS.ids) {
        return Result.err(new TooManyOrderItems());
      }
      const [items, members] = await Promise.all([
        scope.tx
          .select(collectionColumns)
          .from(collection)
          .where(inOrders)
          .orderBy(asc(collection.id))
          .for("update"),
        lockListMembers(
          scope.tx,
          or(
            membersOfDoomedItems(scope.tx, userId, inOrders),
            and(eq(listMember.userId, userId), isAnyOf(listMember.orderId, input.orderIds)),
          ),
        ),
      ]);
      const itemsOf = Map.groupBy(items, (row) => row.orderId);
      const placesOf = Map.groupBy(members, (member) => member.orderId ?? member.collectionId);
      return Result.ok(
        await moveToTrash(scope.tx, userId, {
          records: orders.map((row) => {
            const { deleted = [], detached = [] } = Object.groupBy(
              itemsOf.get(row.id) ?? [],
              ({ status }) => (status === "Owned" ? "detached" : "deleted"),
            );
            return {
              kind: "order",
              title: row.title,
              orderId: null,
              snapshot: {
                order: row,
                items: deleted,
                detached: detached.map(({ id, orderRank }) => ({ id, orderRank })),
                members: [row, ...deleted].flatMap(({ id }) => placesOf.get(id) ?? []),
              },
            };
          }),
          deletes: [
            scope.tx.delete(collection).where(and(inOrders, ne(collection.status, "Owned"))),
            // The foreign key would detach these too, but with one update for each Order.
            scope.tx
              .update(collection)
              .set({ orderId: null })
              .where(and(inOrders, eq(collection.status, "Owned"))),
            scope.tx
              .delete(order)
              .where(and(eq(order.userId, userId), isAnyOf(order.id, input.orderIds))),
          ],
        }),
      );
    },
  ),

  removeItems: command(
    { action: "orders.delete_items", internalErrorMessage: "Failed to delete order items" },
    async (scope, input: { readonly collectionIds: string[] }) => {
      scope.log.set({ delete: { itemCount: input.collectionIds.length } });
      const removed = await removeItems(scope.tx, scope.viewer.userId, input.collectionIds);
      return removed ? Result.ok(removed) : Result.err(new SomeOrderItemsNotFound());
    },
  ),

  removeItem: command(
    { action: "orders.delete_item", internalErrorMessage: "Failed to delete order item" },
    async (scope, input: { readonly orderId: string; readonly collectionId: string }) => {
      scope.log.set({ order: { id: input.orderId }, item: { collectionId: input.collectionId } });
      const removed = await removeItems(
        scope.tx,
        scope.viewer.userId,
        [input.collectionId],
        input.orderId,
      );
      return removed ? Result.ok(removed) : Result.err(new OrderItemNotFound());
    },
  ),
};
