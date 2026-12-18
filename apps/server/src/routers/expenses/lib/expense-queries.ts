import type { Category, ShippingMethod } from "@myakiba/contracts/shared/types";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import type { ReadTx } from "@myakiba/db/tx";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { and, count, desc, eq, gte, inArray, isNotNull, lte, sql, sum } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import {
  itemOrderJoin,
  orderFees,
  orderIsPaid,
  paidItemCount,
  paidItemPrice,
  selectSpend,
  selectUnpaidCosts,
} from "@/lib/order-money";
import type { ExpenseFilters } from "../model";

export interface SpendRow {
  readonly spend: number;
  readonly undatedSpend: number;
}

export interface OrderTotalRow {
  readonly shippingSpend: number;
  readonly taxesSpend: number;
  readonly dutiesSpend: number;
  readonly tariffsSpend: number;
  readonly miscSpend: number;
  readonly orderItemSpend: number;
  readonly orderSpend: number;
  readonly paidOrderCount: number;
  readonly orderItemCount: number;
}

export interface MonthRow {
  readonly month: string;
  readonly spend: number;
}

export interface CollectionSummaryRow {
  readonly spend: number;
  readonly itemCount: number;
  readonly paidItemCount: number;
  readonly shopCount: number;
}

export interface CollectionCategoryRow {
  readonly category: Category;
  readonly count: number;
  readonly spend: number;
}

export interface ShippingMethodTotalRow {
  readonly shippingMethod: ShippingMethod;
  readonly shippingSpend: number;
  readonly orderCount: number;
  readonly chargedOrderCount: number;
  readonly freeOrderCount: number;
}

export interface UnpaidCostsRow {
  readonly unpaidOrderCount: number;
  readonly unpaidCosts: number;
}

function realizedOrderDateSql(): SQL<string | null> {
  return sql<
    string | null
  >`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;
}

export function realizedOrderDateWithPrecisionSql() {
  const dated = sql`COALESCE(${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate})`;
  return sql<ReleaseDate | null>`CASE
    WHEN ${dated} IS NOT NULL THEN jsonb_build_object('start', ${dated}, 'precision', 'day')
    WHEN ${order.releaseDate} IS NOT NULL
      THEN jsonb_build_object('start', ${order.releaseDate}, 'precision', ${order.releaseDatePrecision})
  END`;
}

function ownItemDateSql(): SQL<string | null> {
  return sql<
    string | null
  >`COALESCE(${collection.paymentDate}, ${collection.collectionDate}, ${collection.shippingDate}, ${collection.orderDate})`;
}

function realizedItemDateSql(): SQL {
  return sql`COALESCE(${collection.paymentDate}, ${collection.collectionDate}, ${collection.shippingDate}, ${collection.orderDate}, ${order.paymentDate}, ${order.collectionDate}, ${order.shippingDate}, ${order.orderDate}, ${order.releaseDate})`;
}

function inRange(day: SQL, filters: ExpenseFilters): SQL | undefined {
  return and(
    filters.dateStart ? gte(day, filters.dateStart) : undefined,
    filters.dateEnd ? lte(day, filters.dateEnd) : undefined,
  );
}

type DateMode = "total" | "monthly";

function dateWhere(dateSql: SQL, filters: ExpenseFilters, mode: DateMode) {
  return and(mode === "monthly" ? isNotNull(dateSql) : undefined, inRange(dateSql, filters));
}

function monthSql(dateSql: SQL): SQL<string> {
  return sql<string>`to_char(date_trunc('month', ${dateSql}), 'YYYY-MM')`;
}

function collectionShopWhere(shop: ExpenseFilters["shop"]): SQL | undefined {
  return shop && shop.length > 0 ? inArray(collection.shop, shop) : undefined;
}

function shopWhere(shop: ExpenseFilters["shop"]): SQL | undefined {
  return shop && shop.length > 0 ? inArray(order.shop, shop) : undefined;
}

export async function getSpend(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<SpendRow> {
  const [row] = await selectSpend(
    tx,
    {
      orders: {
        where: and(eq(order.userId, userId), shopWhere(filters.shop)),
        day: realizedOrderDateSql(),
      },
      items: {
        where: and(eq(collection.userId, userId), collectionShopWhere(filters.shop)),
        day: ownItemDateSql(),
      },
    },
    (day) => inRange(day, filters),
  );
  return row ?? { spend: 0, undatedSpend: 0 };
}

export async function getCollectionSummary(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<CollectionSummaryRow> {
  const [row] = await tx
    .select({
      spend: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)::double precision`,
      itemCount: sql<number>`${count(collection.id)}::integer`,
      paidItemCount: sql<number>`${paidItemCount}::integer`,
      shopCount: sql<number>`COUNT(DISTINCT NULLIF(${collection.shop}, ''))::integer`,
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .where(collectionWhere(userId, filters, "total"));

  return row ?? { spend: 0, itemCount: 0, paidItemCount: 0, shopCount: 0 };
}

export function getCollectionCategoryRows(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<CollectionCategoryRow[]> {
  return tx
    .select({
      category: sql<Category>`${item.category}::text`,
      count: sql<number>`${count(collection.id)}::integer`,
      spend: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)::double precision`,
    })
    .from(collection)
    .innerJoin(item, eq(collection.itemId, item.id))
    .leftJoin(...itemOrderJoin)
    .where(and(collectionWhere(userId, filters, "total"), isNotNull(item.category)))
    .groupBy(item.category)
    .orderBy(desc(count(collection.id)), item.category);
}

export function collectionWhere(
  userId: string,
  filters: ExpenseFilters,
  mode: DateMode,
): SQL | undefined {
  return and(
    eq(collection.userId, userId),
    eq(collection.status, "Owned"),
    collectionShopWhere(filters.shop),
    dateWhere(realizedItemDateSql(), filters, mode),
  );
}

function matchingOrderWhere(
  userId: string,
  filters: ExpenseFilters,
  mode: DateMode,
): SQL | undefined {
  return and(
    eq(order.userId, userId),
    shopWhere(filters.shop),
    dateWhere(realizedOrderDateSql(), filters, mode),
  );
}

export function paidOrderWhere(
  userId: string,
  filters: ExpenseFilters,
  mode: DateMode,
): SQL | undefined {
  return and(matchingOrderWhere(userId, filters, mode), orderIsPaid);
}

export function createOrderItemSpendByOrder(tx: ReadTx, userId: string, filters: ExpenseFilters) {
  return tx
    .select({
      orderId: collection.orderId,
      itemSpend: sql<number>`COALESCE(${sum(collection.price)}, 0)::double precision`.as(
        "itemSpend",
      ),
      itemCount: count(collection.id).as("itemCount"),
    })
    .from(collection)
    .innerJoin(order, eq(collection.orderId, order.id))
    .where(
      and(eq(collection.userId, userId), matchingOrderWhere(userId, filters, "total"), orderIsPaid),
    )
    .groupBy(collection.orderId)
    .as("order_items");
}

function feeSpend(fee: SQL | AnyColumn): SQL<number> {
  return sql<number>`COALESCE(SUM(${fee}) FILTER (WHERE ${orderIsPaid}), 0)::double precision`;
}

export function orderSpendSums(orderItems: ReturnType<typeof createOrderItemSpendByOrder>) {
  const orderItemSpend = sql<number>`COALESCE(${sum(sql`COALESCE(${orderItems.itemSpend}, 0)`)}, 0)::double precision`;
  const fees = feeSpend(orderFees);
  return {
    orderItemSpend,
    orderItemCount: sql<number>`COALESCE(${sum(sql`COALESCE(${orderItems.itemCount}, 0)`)}, 0)::integer`,
    fees,
    orderSpend: sql<number>`${orderItemSpend} + ${fees}`,
    paidOrderCount: sql<number>`(COUNT(*) FILTER (WHERE ${orderIsPaid}))::integer`,
  };
}

export const EMPTY_ORDER_TOTAL = {
  shippingSpend: 0,
  taxesSpend: 0,
  dutiesSpend: 0,
  tariffsSpend: 0,
  miscSpend: 0,
  orderItemSpend: 0,
  orderSpend: 0,
  paidOrderCount: 0,
  orderItemCount: 0,
} as const;

export function getOwnedItemMonths(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<MonthRow[]> {
  const month = monthSql(realizedItemDateSql());
  return tx
    .select({ month, spend: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)::double precision` })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .where(collectionWhere(userId, filters, "monthly"))
    .groupBy(month)
    .orderBy(month);
}

export function getOrderTotals(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<OrderTotalRow[]> {
  const orderItems = createOrderItemSpendByOrder(tx, userId, filters);
  const { orderItemSpend, orderItemCount, orderSpend, paidOrderCount } = orderSpendSums(orderItems);
  return tx
    .select({
      shippingSpend: feeSpend(order.shippingFee),
      taxesSpend: feeSpend(order.taxes),
      dutiesSpend: feeSpend(order.duties),
      tariffsSpend: feeSpend(order.tariffs),
      miscSpend: feeSpend(order.miscFees),
      orderItemSpend,
      orderSpend,
      orderItemCount,
      paidOrderCount,
    })
    .from(order)
    .leftJoin(orderItems, eq(order.id, orderItems.orderId))
    .where(paidOrderWhere(userId, filters, "total"));
}

export function getOrderMonths(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<MonthRow[]> {
  const orderItems = createOrderItemSpendByOrder(tx, userId, filters);
  const { orderSpend } = orderSpendSums(orderItems);
  const month = monthSql(realizedOrderDateSql());
  return tx
    .select({ month, spend: orderSpend })
    .from(order)
    .leftJoin(orderItems, eq(order.id, orderItems.orderId))
    .where(paidOrderWhere(userId, filters, "monthly"))
    .groupBy(month)
    .orderBy(month);
}

export async function getUnpaidCosts(
  tx: ReadTx,
  userId: string,
  shop: ExpenseFilters["shop"],
): Promise<UnpaidCostsRow> {
  const [row] = await selectUnpaidCosts(tx, and(eq(order.userId, userId), shopWhere(shop)));
  return row ?? { unpaidOrderCount: 0, unpaidCosts: 0 };
}

export function getShippingMonths(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<MonthRow[]> {
  const month = monthSql(realizedOrderDateSql());
  return tx
    .select({ month, spend: sql<number>`COALESCE(${sum(order.shippingFee)}, 0)::double precision` })
    .from(order)
    .where(paidOrderWhere(userId, filters, "monthly"))
    .groupBy(month)
    .orderBy(month);
}

export function getShippingMethodTotals(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
): Promise<ShippingMethodTotalRow[]> {
  return tx
    .select({
      shippingMethod: order.shippingMethod,
      shippingSpend: sql<number>`COALESCE(${sum(order.shippingFee)}, 0)::double precision`,
      orderCount: sql<number>`${count(order.id)}::integer`,
      chargedOrderCount: sql<number>`COUNT(${order.id}) FILTER (WHERE ${order.shippingFee} > 0)::integer`,
      freeOrderCount: sql<number>`COUNT(${order.id}) FILTER (WHERE ${order.shippingFee} = 0)::integer`,
    })
    .from(order)
    .where(paidOrderWhere(userId, filters, "total"))
    .groupBy(order.shippingMethod)
    .orderBy(order.shippingMethod);
}
