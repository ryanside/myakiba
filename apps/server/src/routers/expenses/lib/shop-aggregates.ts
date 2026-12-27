import type { ReadTx } from "@myakiba/db/tx";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { asc, count, desc, eq, sql, sum } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm";
import { paginateBy } from "@/domain/kernel";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import type {
  ExpenseFilters,
  ExpenseOrder,
  ExpenseShopFilters,
  ExpenseShopsResponse,
  ShopExpansionItem,
  ShopExpansionResponse,
} from "@myakiba/contracts/expenses/schema";
import { EXPENSE_NAMED_SHOP_ID_PREFIX, EXPENSE_UNASSIGNED_SHOP_ID } from "../model";
import {
  collectionWhere,
  createOrderItemSpendByOrder,
  getShippingMethodTotals,
  orderSpendSums,
  paidOrderWhere,
  realizedOrderDateWithPrecisionSql,
} from "./expense-queries";
import type { Selected } from "./expense-queries";
import { itemOrderJoin, orderFees, paidItemCount, paidItemPrice } from "@/lib/order-money";
import { itemImageSql } from "@/lib/item-image-url";
import { containing } from "@/lib/searched-text";
import { collectionItemJoin } from "@/lib/owned-item";

const EMPTY_FEE_BREAKDOWN = {
  shipping: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
} as const;

function shopId(shop: string): string {
  return shop === "" ? EXPENSE_UNASSIGNED_SHOP_ID : `${EXPENSE_NAMED_SHOP_ID_PREFIX}${shop}`;
}

function rawShop(id: string): string {
  if (id === EXPENSE_UNASSIGNED_SHOP_ID) return "";
  return id.slice(EXPENSE_NAMED_SHOP_ID_PREFIX.length);
}

const matchesShop = (shop: AnyColumn, search: string | undefined) =>
  search ? sql`COALESCE(NULLIF(${shop}, ''), 'Unassigned') ILIKE ${containing(search)}` : undefined;

export async function getScopedShopRows(
  tx: ReadTx,
  userId: string,
  filters: ExpenseShopFilters,
): Promise<ExpenseShopsResponse> {
  switch (filters.scope) {
    case "collection":
      return getCollectionShopRows(tx, userId, filters);
    case "orders":
      return getOrdersShopRows(tx, userId, filters);
    case "shipping":
      return getShippingShopRows(tx, userId, filters);
  }
}

async function getCollectionShopRows(
  tx: ReadTx,
  userId: string,
  filters: ExpenseShopFilters,
): Promise<ExpenseShopsResponse> {
  const grouped = tx.$with("shop_agg").as(
    tx
      .select({
        shop: collection.shop,
        spend: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)::double precision`.as("spend"),
        itemCount: sql<number>`${count(collection.id)}::integer`.as("item_count"),
        paidItemCount: sql<number>`${paidItemCount}::integer`.as("paid_item_count"),
      })
      .from(collection)
      .leftJoin(...itemOrderJoin)
      .where(collectionWhere(userId, filters, "total"))
      .groupBy(collection.shop),
  );
  const page = await paginateBy(
    { limit: filters.limit ?? 10, offset: filters.offset ?? 0 },
    {
      select: {
        shop: grouped.shop,
        spend: grouped.spend,
        itemCount: grouped.itemCount,
        paidItemCount: grouped.paidItemCount,
        totalScopedSpend: sql<number>`(SELECT SUM(${grouped.spend}) FROM ${grouped})::double precision`,
      },
      rows: (fields) =>
        tx
          .with(grouped)
          .select(fields)
          .from(grouped)
          .where(matchesShop(grouped.shop, filters.search))
          .$dynamic(),
      orderBy: [
        [grouped.spend, "desc"],
        [grouped.shop, "asc"],
      ],
    },
  );

  return {
    items: page.items.map((row) => ({
      scope: "collection",
      id: shopId(row.shop),
      shop: row.shop,
      spend: row.spend,
      share: row.totalScopedSpend > 0 ? (row.spend / row.totalScopedSpend) * 100 : 0,
      itemCount: row.itemCount,
      averageItemCost: row.paidItemCount > 0 ? Math.round(row.spend / row.paidItemCount) : 0,
    })),
    totalCount: page.totalCount,
  };
}

async function getOrdersShopRows(
  tx: ReadTx,
  userId: string,
  filters: ExpenseShopFilters,
): Promise<ExpenseShopsResponse> {
  const orderItems = createOrderItemSpendByOrder(tx, userId, filters);
  const sums = orderSpendSums(orderItems);
  const grouped = tx.$with("shop_agg").as(
    tx
      .select({
        shop: order.shop,
        spend: sums.orderSpend.as("spend"),
        orderCount: sums.paidOrderCount.as("order_count"),
        orderItemCount: sums.orderItemCount.as("order_item_count"),
        fees: sums.fees.as("fees"),
      })
      .from(order)
      .leftJoin(orderItems, eq(order.id, orderItems.orderId))
      .where(paidOrderWhere(userId, filters, "total"))
      .groupBy(order.shop),
  );
  const page = await paginateBy(
    { limit: filters.limit ?? 10, offset: filters.offset ?? 0 },
    {
      select: {
        shop: grouped.shop,
        spend: grouped.spend,
        orderCount: grouped.orderCount,
        orderItemCount: grouped.orderItemCount,
        fees: grouped.fees,
        totalScopedSpend: sql<number>`(SELECT SUM(${grouped.spend}) FROM ${grouped})::double precision`,
      },
      rows: (fields) =>
        tx
          .with(orderItems, grouped)
          .select(fields)
          .from(grouped)
          .where(matchesShop(grouped.shop, filters.search))
          .$dynamic(),
      orderBy: [
        [grouped.spend, "desc"],
        [grouped.shop, "asc"],
      ],
    },
  );

  return {
    items: page.items.map((row) => ({
      scope: "orders",
      id: shopId(row.shop),
      shop: row.shop,
      spend: row.spend,
      share: row.totalScopedSpend > 0 ? (row.spend / row.totalScopedSpend) * 100 : 0,
      orderCount: row.orderCount,
      averageOrder: row.orderCount > 0 ? Math.round(row.spend / row.orderCount) : 0,
      orderItemCount: row.orderItemCount,
      fees: row.fees,
    })),
    totalCount: page.totalCount,
  };
}

async function getShippingShopRows(
  tx: ReadTx,
  userId: string,
  filters: ExpenseShopFilters,
): Promise<ExpenseShopsResponse> {
  const grouped = tx.$with("shop_agg").as(
    tx
      .select({
        shop: order.shop,
        spend: sql<number>`COALESCE(${sum(order.shippingFee)}, 0)::double precision`.as("spend"),
        orderCount: sql<number>`${count(order.id)}::integer`.as("order_count"),
      })
      .from(order)
      .where(paidOrderWhere(userId, filters, "total"))
      .groupBy(order.shop),
  );
  const page = await paginateBy(
    { limit: filters.limit ?? 10, offset: filters.offset ?? 0 },
    {
      select: {
        shop: grouped.shop,
        spend: grouped.spend,
        orderCount: grouped.orderCount,
        totalScopedSpend: sql<number>`(SELECT SUM(${grouped.spend}) FROM ${grouped})::double precision`,
      },
      rows: (fields) =>
        tx
          .with(grouped)
          .select(fields)
          .from(grouped)
          .where(matchesShop(grouped.shop, filters.search))
          .$dynamic(),
      orderBy: [
        [grouped.spend, "desc"],
        [grouped.shop, "asc"],
      ],
    },
  );

  return {
    items: page.items.map((row) => ({
      scope: "shipping",
      id: shopId(row.shop),
      shop: row.shop,
      spend: row.spend,
      share: row.totalScopedSpend > 0 ? (row.spend / row.totalScopedSpend) * 100 : 0,
      orderCount: row.orderCount,
      averageShipping: row.orderCount > 0 ? Math.round(row.spend / row.orderCount) : 0,
    })),
    totalCount: page.totalCount,
  };
}

export async function loadScopedShopExpansion(
  tx: ReadTx,
  userId: string,
  shopIdValue: string,
  filters: ExpenseShopFilters,
): Promise<ShopExpansionResponse> {
  const shop = rawShop(shopIdValue);
  const scopedFilters: ExpenseFilters = {
    dateStart: filters.dateStart,
    dateEnd: filters.dateEnd,
    shop: [shop],
  };

  switch (filters.scope) {
    case "collection":
      return {
        scope: "collection",
        items: await loadCollectionItems(tx, userId, scopedFilters),
      };
    case "orders": {
      const [feeBreakdown, topOrders] = await Promise.all([
        loadFeeBreakdown(tx, userId, scopedFilters),
        loadTopOrders(tx, userId, scopedFilters, "orders"),
      ]);
      return { scope: "orders", feeBreakdown, topOrders };
    }
    case "shipping": {
      const [methodRows, topOrders] = await Promise.all([
        getShippingMethodTotals(tx, userId, scopedFilters),
        loadTopOrders(tx, userId, scopedFilters, "shipping"),
      ]);
      return {
        scope: "shipping",
        methods: methodRows
          .filter((row) => row.shippingSpend > 0)
          .toSorted((left, right) => right.shippingSpend - left.shippingSpend)
          .map((row) => ({
            method: row.shippingMethod,
            spend: row.shippingSpend,
            orderCount: row.orderCount,
          })),
        topOrders,
      };
    }
  }
}

function loadCollectionItems(tx: ReadTx, userId: string, filters: ExpenseFilters) {
  return tx
    .select({
      collectionId: collection.id,
      itemId: item.id,
      externalId: item.externalId,
      title: item.title,
      image: itemImageSql().as("image"),
    } satisfies Selected<keyof ShopExpansionItem>)
    .from(collection)
    .innerJoin(...collectionItemJoin)
    .leftJoin(...itemOrderJoin)
    .where(collectionWhere(userId, filters, "total"))
    .orderBy(desc(collection.paymentDate), desc(collection.createdAt), desc(collection.id))
    .limit(6);
}

async function loadFeeBreakdown(tx: ReadTx, userId: string, filters: ExpenseFilters) {
  const [row] = await tx
    .select({
      shipping: sql<number>`COALESCE(${sum(order.shippingFee)}, 0)::double precision`,
      taxes: sql<number>`COALESCE(${sum(order.taxes)}, 0)::double precision`,
      duties: sql<number>`COALESCE(${sum(order.duties)}, 0)::double precision`,
      tariffs: sql<number>`COALESCE(${sum(order.tariffs)}, 0)::double precision`,
      miscFees: sql<number>`COALESCE(${sum(order.miscFees)}, 0)::double precision`,
    })
    .from(order)
    .where(paidOrderWhere(userId, filters, "total"));

  return row ?? EMPTY_FEE_BREAKDOWN;
}

async function loadTopOrders(
  tx: ReadTx,
  userId: string,
  filters: ExpenseFilters,
  scope: "orders" | "shipping",
) {
  const orderItems = createOrderItemSpendByOrder(tx, userId, filters);
  const orderFeeSpend = sql<number>`${orderFees}::double precision`;
  const rows = await tx
    .select({
      orderId: order.id,
      title: order.title,
      shop: order.shop,
      expenseDate: realizedOrderDateWithPrecisionSql(),
      images: orderPreviewImagesSql,
      itemSpend: sql<number>`COALESCE(${orderItems.itemSpend}, 0)::double precision`,
      feeSpend: orderFeeSpend,
    } satisfies Partial<Selected<keyof ExpenseOrder | "itemSpend">>)
    .from(order)
    .leftJoin(orderItems, eq(order.id, orderItems.orderId))
    .where(paidOrderWhere(userId, filters, "total"))
    .orderBy(
      desc(
        scope === "shipping"
          ? order.shippingFee
          : sql`COALESCE(${orderItems.itemSpend}, 0) + ${orderFeeSpend}`,
      ),
      asc(sql`LOWER(${order.title})`),
      asc(order.title),
      asc(order.id),
    )
    .limit(5);

  return rows.map(({ itemSpend, ...row }) => ({
    ...row,
    images: row.images.slice(0, 4),
    totalSpend: itemSpend + row.feeSpend,
  }));
}
