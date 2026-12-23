import { and, asc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { advanceOrderReleaseDatesForCollectionItems } from "@myakiba/db/order-release-date";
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
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { fillColumns } from "@/lib/fill-columns";
import type { CascadeColumns } from "@/lib/fill-columns";
import { foundAll } from "@/lib/found-all";
import { lockListMembers } from "@/lib/list-members";
import { directionOf, lockInManualOrder, planRankMove, writeRanks } from "@/lib/manual-rank";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { reachedDates } from "@/lib/reached-dates";
import { Result, panic } from "better-result";
import { command, paginate, query } from "@/domain/kernel";
import type { Viewer } from "@/domain/viewer";
import { OrderItemNotFound } from "./errors/order-item-not-found";
import { OrderItemsNotFound } from "./errors/order-items-not-found";
import { OrderNotFound } from "./errors/order-not-found";
import { SomeOrderItemsNotFound } from "./errors/some-order-items-not-found";
import { SomeOrdersNotFound } from "./errors/some-orders-not-found";
import type { OrdersQuery } from "./model";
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
  orderPaidItemCount,
  orderSpend,
  orderTotal,
  orderUnpaidCosts,
} from "@/lib/order-money";
import {
  optionalReleaseDateOf,
  overdueFromOf,
  releaseDateOf,
  withOrderReleaseColumns,
} from "@/lib/release-date";

const itemCount = sql<number>`COUNT(${collection.id})`.mapWith(Number);
const realizedOrderDate = sql`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;

function listFilters(userId: string, filters: OrdersQuery): SQL | undefined {
  return and(
    eq(order.userId, userId),
    filters.search ? ilike(order.title, `%${filters.search}%`) : undefined,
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

/** An `Order` as the API sends it. */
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

/** An `OrderItem` as the API sends it. */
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
  releaseBarcode: item_release.barcode,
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

/** The user's Orders with these ids, in the ids' order. An id that is not theirs is left out. */
async function ordersById(tx: ReadTx, userId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const found = await tx
    .select(orderRow)
    .from(order)
    .leftJoin(collection, eq(order.id, collection.orderId))
    .where(and(eq(order.userId, userId), inArray(order.id, ids)))
    .groupBy(order.id);
  return inIdOrder(ids, found);
}

/** An Order's items, joined to what an `OrderItem` shows of the Item and its selected release. */
const orderItemRows = (
  { tx, viewer }: { readonly tx: ReadTx; readonly viewer: Viewer },
  orderId: string,
  fields: typeof orderItemRow,
  among?: SQL,
) =>
  tx
    .select(fields)
    .from(collection)
    .innerJoin(item, eq(collection.itemId, item.id))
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

/**
 * Locks Orders about to be deleted, in id order. Deleting an Order sets its items' order_id to
 * null, so an item that joined it after its items were read would stay Ordered or Shipped outside
 * any Order.
 */
async function lockOrdersToDelete(tx: Tx, userId: string, orderIds: readonly string[]) {
  await tx
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.userId, userId), inArray(order.id, orderIds)))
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

/** Detaches the Owned items and deletes the rest. Returns how many rows it touched. */
async function removeItems(
  tx: Tx,
  userId: string,
  collectionIds: string[],
  orderId?: string,
): Promise<number> {
  const selected = and(
    eq(collection.userId, userId),
    inArray(collection.id, collectionIds),
    orderId === undefined ? undefined : eq(collection.orderId, orderId),
  );

  await tx
    .select({ id: collection.id })
    .from(collection)
    .where(selected)
    .orderBy(asc(collection.id))
    .for("update");
  await lockListMembers(tx, membersOfDoomedItems(tx, userId, selected));
  const detached = await tx
    .update(collection)
    .set({ orderId: null })
    .where(and(selected, eq(collection.status, "Owned")))
    .returning({ id: collection.id });
  const deleted = await tx
    .delete(collection)
    .where(and(selected, ne(collection.status, "Owned")))
    .returning({ id: collection.id });

  return detached.length + deleted.length;
}

/** Places Orders in Manual Order. It locks every Order of the user, since a move can renumber any. */
async function placeOrders(
  tx: Tx,
  userId: string,
  move: PositionOrderInput,
): Promise<Result<void, SomeOrdersNotFound>> {
  const rows = await lockInManualOrder(tx, {
    id: order.id,
    rank: order.manualRank,
    createdAt: order.createdAt,
    where: eq(order.userId, userId),
  });
  const plan = planRankMove(rows, move);
  if (plan.kind === "not_found") return Result.err(new SomeOrdersNotFound());

  await writeRanks(tx, order.manualRank, plan.updates);
  return Result.ok();
}

type OrderEditInput = {
  readonly orderId: string;
  readonly order: OrderEdit;
  readonly cascadeOptions: CascadeOptions;
  readonly today: string;
};

/**
 * Updates the Order, then copies each listed field the edit changed to the items that still
 * held the Order's old value, so a value set on one item stays. It locks the Order, then its
 * items in id order, as Orders.fill does.
 */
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
    .toSorted(statusLast);
  if (changed.length === 0) return Result.ok();

  const items = and(eq(collection.userId, userId), eq(collection.orderId, input.orderId));
  await tx
    .select({ id: collection.id })
    .from(collection)
    .where(items)
    .orderBy(asc(collection.id))
    .for("no key update");
  for (const field of changed) {
    const old = before[field];
    const copied = Object.fromEntries([[field, input.order[field]]]);
    await tx
      .update(collection)
      .set({ ...copied, ...reachedDates(collection, copied, input.today) })
      .where(and(items, old === null ? isNull(collection[field]) : eq(collection[field], old)));
  }
  return Result.ok();
}

export const Orders = {
  ids: query(
    { action: "orders.ids", failure: "Failed to get orders" },
    async (scope, input: OrdersQuery) => {
      const userId = scope.viewer.userId;
      const rows = (fields: typeof orderRow) =>
        scope.tx
          .select(fields)
          .from(order)
          .leftJoin(collection, eq(order.id, collection.orderId))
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
        scope,
        { sort: input.sort, order: directionOf(input), ...EVERY_MATCH },
        {
          select: orderRow,
          first: HEAD,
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
    { action: "orders.rows", failure: "Failed to get orders" },
    async (scope, { ids }: { readonly ids: readonly string[] }) =>
      Result.ok(await ordersById(scope.tx, scope.viewer.userId, ids)),
  ),

  get: query(
    { action: "orders.get", failure: "Failed to get order" },
    async (scope, input: { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const [found] = await ordersById(scope.tx, scope.viewer.userId, [input.orderId]);
      return found ? Result.ok(found) : Result.err(new OrderNotFound());
    },
  ),

  items: query(
    { action: "orders.items", failure: "Failed to get order items" },
    async (scope, input: OrderItemsQuery & { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const { items, totalCount } = await paginate(
        scope,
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
    { action: "orders.item_ids", failure: "Failed to get order items" },
    async (scope, { orderId, ...sorting }: OrderItemIdsQuery & { readonly orderId: string }) => {
      scope.log.set({ order: { id: orderId } });
      const page = await paginate(
        scope,
        { sort: sorting.sort, order: directionOf(sorting), ...EVERY_MATCH },
        {
          select: orderItemRow,
          first: HEAD,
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
    { action: "orders.item_rows", failure: "Failed to get order items" },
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
    { action: "orders.item_releases", failure: "Failed to get order item releases" },
    async (scope, input: { readonly orderId: string }) => {
      scope.log.set({ order: { id: input.orderId } });
      const releases = await scope.tx
        .select({
          releaseDate: releaseDateOf(item_release.date, item_release.datePrecision),
          itemImage: itemImageSql().as("item_image"),
        })
        .from(collection)
        .innerJoin(item, eq(collection.itemId, item.id))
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
    { action: "orders.merge_draft", failure: "Couldn't load the orders to merge." },
    async (scope, input: { readonly orderIds: string[] }) => {
      scope.log.set({ draft: { orderCount: input.orderIds.length } });
      const sources = await scope.tx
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
    { action: "orders.new_order_draft", failure: "Couldn't load the selected items." },
    async (scope, input: { readonly collectionIds: string[] }) => {
      scope.log.set({ draft: { itemCount: input.collectionIds.length } });
      const items = await scope.tx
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
    { action: "orders.merge", failure: "Failed to merge orders" },
    async (
      scope,
      input: {
        readonly orderIds: string[];
        readonly newOrder: NewOrder;
      },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({ merge: { orderCount: input.orderIds.length } });
      await lockOrdersToDelete(scope.tx, userId, input.orderIds);
      const items = and(eq(collection.userId, userId), inArray(collection.orderId, input.orderIds));
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(items)
        .orderBy(asc(collection.id))
        .for("no key update");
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
      if (moved.length === 0) return Result.err(new OrderItemsNotFound());

      await advanceOrderReleaseDatesForCollectionItems(
        scope.tx,
        moved.map(({ id }) => id),
      );

      const deleted = await scope.tx
        .delete(order)
        .where(and(eq(order.userId, userId), inArray(order.id, input.orderIds)))
        .returning({ id: order.id });
      if (!foundAll(input.orderIds, deleted.length)) {
        return Result.err(new SomeOrdersNotFound());
      }

      return Result.ok("Orders merged successfully" as const);
    },
  ),

  split: command(
    { action: "orders.split", failure: "Failed to split orders" },
    async (
      scope,
      input: {
        readonly collectionIds: string[];
        readonly newOrder: NewOrder;
      },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({ split: { itemCount: input.collectionIds.length } });
      const items = and(eq(collection.userId, userId), inArray(collection.id, input.collectionIds));
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(items)
        .orderBy(asc(collection.id))
        .for("no key update");
      const [inserted] = await scope.tx
        .insert(order)
        .values({ userId, ...withOrderReleaseColumns(input.newOrder) })
        .returning();
      if (!inserted)
        panic(
          "Inserting the split order returned no row, so orders.split has no order to move items into",
        );

      const moved = await scope.tx
        .update(collection)
        .set({ orderId: inserted.id, orderRank: null })
        .where(items)
        .returning({ id: collection.id });
      if (!foundAll(input.collectionIds, moved.length)) {
        return Result.err(new OrderItemsNotFound());
      }

      await advanceOrderReleaseDatesForCollectionItems(
        scope.tx,
        moved.map(({ id }) => id),
      );

      return Result.ok("Items split successfully" as const);
    },
  ),

  moveItems: command(
    { action: "orders.move_items", failure: "Failed to move items" },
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
          ? or(inArray(collection.orderId, input.orderIds), isNull(collection.orderId))
          : undefined,
      );
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(movable)
        .orderBy(asc(collection.id))
        .for("no key update");
      const moved = await scope.tx
        .update(collection)
        .set({
          orderId: input.targetOrderId,
          // An item already in the target Order keeps its place there.
          orderRank: sql`CASE WHEN ${collection.orderId} = ${input.targetOrderId} THEN ${collection.orderRank} END`,
        })
        .where(movable)
        .returning({ id: collection.id });
      if (!foundAll(input.collectionIds, moved.length)) {
        return Result.err(new OrderItemsNotFound());
      }

      await advanceOrderReleaseDatesForCollectionItems(
        scope.tx,
        moved.map(({ id }) => id),
      );
      return Result.ok("Items moved successfully" as const);
    },
  ),

  move: command(
    { action: "orders.move", failure: "Failed to move orders" },
    async (scope, input: PositionOrderInput) => {
      scope.log.set({ orders: { movedCount: input.movedIds.length } });
      const placed = await placeOrders(scope.tx, scope.viewer.userId, input);
      return placed.map(() => "Orders moved" as const);
    },
  ),

  /** Places an Order's items in Manual Order on its own page. Their place on the Collection page stays. */
  moveOrderItems: command(
    { action: "orders.move_order_items", failure: "Failed to move order items" },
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
    { action: "orders.update", failure: "Failed to update order" },
    async (scope, input: OrderEditInput) => {
      scope.log.set({ order: { id: input.orderId } });
      const edited = await editOrder(scope.tx, scope.viewer.userId, input);
      return edited.map(() => "Order updated successfully" as const);
    },
  ),

  /**
   * Moves a card to another column of the Dashboard board, beside another Order. The place comes
   * first, since it locks every Order in id order and the edit locks one.
   */
  moveOnBoard: command(
    { action: "orders.move_on_board", failure: "Failed to move order" },
    async (
      scope,
      {
        orderId,
        status,
        today,
        ...beside
      }: BoardMove & { readonly orderId: string; readonly today: string },
    ) => {
      const userId = scope.viewer.userId;
      scope.log.set({ order: { id: orderId } });
      return Result.gen(async function* () {
        yield* Result.await(placeOrders(scope.tx, userId, { movedIds: [orderId], ...beside }));
        yield* Result.await(
          editOrder(scope.tx, userId, {
            orderId,
            order: { status },
            cascadeOptions: ["status"],
            today,
          }),
        );
        return Result.ok("Order moved" as const);
      });
    },
  ),

  /**
   * Writes one field to every listed Order and, for every field but Paid, cascades it to their
   * items, or writes nothing. A status or Paid fill also dates each row it moves.
   * It locks the Orders, then their items, each in id order, the order Collection.fill locks
   * items in, so overlapping fills wait instead of deadlocking.
   */
  fill: command(
    { action: "orders.fill", failure: "Failed to fill orders" },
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
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(and(eq(collection.userId, userId), inArray(collection.orderId, input.orderIds)))
        .orderBy(asc(collection.id))
        .for("no key update");

      const columns = fillColumns(input.fill);
      await scope.tx
        .update(order)
        .set({ ...columns, ...reachedDates(order, columns, input.today), updatedAt: new Date() })
        .where(selected);
      await cascadeToItems(scope.tx, userId, input.orderIds, columns, input.today);
      return Result.ok("Orders filled successfully" as const);
    },
  ),

  /**
   * Deletes the Orders and their not-Owned items, and detaches the Owned ones. It locks the
   * Orders, then their items, each in id order, so no item turns Ordered or Shipped between the
   * delete of the not-Owned items and the detach.
   */
  remove: command(
    { action: "orders.delete_many", failure: "Failed to delete orders" },
    async (scope, input: { readonly orderIds: string[] }) => {
      const userId = scope.viewer.userId;
      scope.log.set({ delete: { orderCount: input.orderIds.length } });
      await lockOrdersToDelete(scope.tx, userId, input.orderIds);
      const items = and(eq(collection.userId, userId), inArray(collection.orderId, input.orderIds));
      await scope.tx
        .select({ id: collection.id })
        .from(collection)
        .where(items)
        .orderBy(asc(collection.id))
        .for("update");
      await lockListMembers(
        scope.tx,
        or(
          membersOfDoomedItems(scope.tx, userId, items),
          and(eq(listMember.userId, userId), inArray(listMember.orderId, input.orderIds)),
        ),
      );
      await scope.tx.delete(collection).where(and(items, ne(collection.status, "Owned")));
      const deleted = await scope.tx
        .delete(order)
        .where(and(eq(order.userId, userId), inArray(order.id, input.orderIds)))
        .returning({ id: order.id });
      if (!foundAll(input.orderIds, deleted.length)) {
        return Result.err(new SomeOrdersNotFound());
      }

      return Result.ok("Orders deleted successfully" as const);
    },
  ),

  removeItems: command(
    { action: "orders.delete_items", failure: "Failed to delete order items" },
    async (scope, input: { readonly collectionIds: string[] }) => {
      scope.log.set({ delete: { itemCount: input.collectionIds.length } });
      const removed = await removeItems(scope.tx, scope.viewer.userId, input.collectionIds);
      if (!foundAll(input.collectionIds, removed)) {
        return Result.err(new SomeOrderItemsNotFound());
      }

      return Result.ok("Order items deleted successfully" as const);
    },
  ),

  removeItem: command(
    { action: "orders.delete_item", failure: "Failed to delete order item" },
    async (scope, input: { readonly orderId: string; readonly collectionId: string }) => {
      scope.log.set({ order: { id: input.orderId }, item: { collectionId: input.collectionId } });
      const removed = await removeItems(
        scope.tx,
        scope.viewer.userId,
        [input.collectionId],
        input.orderId,
      );
      if (removed === 0) return Result.err(new OrderItemNotFound());

      return Result.ok("Order item deleted successfully" as const);
    },
  ),
};
