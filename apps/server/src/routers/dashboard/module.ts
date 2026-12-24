import { eq, count, and, sum, asc, sql, desc, ne, gte, lt, lte, exists, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { item, collection, item_release, order } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import { DASHBOARD_CHART_MONTHS_BACK } from "@myakiba/contracts/shared/constants";
import type { BoardSort } from "@myakiba/contracts/shared/board-sort";
import type { Category, OrderStatus } from "@myakiba/contracts/shared/types";
import { getDateOnlyMonthBounds, toDateOnlyString } from "@myakiba/utils/date-only";
import { joinedImagesWithRepeatsSql, previewOf } from "@/lib/order-preview";
import { Result } from "better-result";
import { prepared, query } from "@/domain/kernel";
import { itemImageSql } from "@/lib/item-image-url";
import {
  itemOrderJoin,
  orderIsPaid,
  orderIsUnpaid,
  orderSpend,
  orderTotal,
  orderUnpaidCosts,
  paidItemPrice,
  selectUnpaidCosts,
} from "@/lib/order-money";
import { optionalReleaseDateOf, overdueFromOf, releaseDateOf } from "@/lib/release-date";

const KANBAN_COLUMN_LIMIT = 25;
const CHART_MONTH_COUNT = 12;
const RELEASE_MONTHS_AHEAD = 2;
const RECENTLY_OWNED_DAYS = 30;

type MonthQuery = { readonly month: number; readonly year: number };

function ordersReleasingInMonth(tx: ReadTx) {
  return tx
    .select({
      orderId: order.id,
      shop: order.shop,
      isUnpaid: sql<boolean>`${orderIsUnpaid}`.as("is_unpaid"),
      itemCount: count(collection.id).as("item_count"),
      itemTotal: sql<number>`COALESCE(${sum(collection.price)}, 0)`.as("item_total"),
      shippingFee: order.shippingFee,
      taxes: order.taxes,
      duties: order.duties,
      tariffs: order.tariffs,
      miscFees: order.miscFees,
      total: orderTotal.as("total"),
      spend: orderSpend.as("spend"),
      unpaidCosts: orderUnpaidCosts.as("unpaid_costs"),
    })
    .from(order)
    .leftJoin(collection, eq(order.id, collection.orderId))
    .where(
      and(
        eq(order.userId, sql.placeholder("userId")),
        gte(order.releaseDate, sql.placeholder("startDate")),
        lte(order.releaseDate, sql.placeholder("endDate")),
      ),
    )
    .groupBy(order.id)
    .as("monthly_orders");
}

const collectionStatsRead = prepared("collection_stats", (tx) =>
  tx
    .select({
      totalItems: count(sql`CASE WHEN ${collection.status} = 'Owned' THEN 1 END`),
      totalSpent: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)`.mapWith(Number),
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .where(eq(collection.userId, sql.placeholder("userId"))),
);

const categoriesOwnedRead = prepared("categories_owned", (tx) =>
  tx
    .select({
      name: sql<Category>`${item.category}::text`,
      count: count(),
      totalValue: sql<number>`COALESCE(${sum(paidItemPrice)}, 0)`.mapWith(Number),
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .innerJoin(item, eq(collection.itemId, item.id))
    .where(and(eq(collection.userId, sql.placeholder("userId")), eq(collection.status, "Owned")))
    .groupBy(item.category)
    .orderBy(desc(count()), asc(item.category)),
);

type BoardQuery = { readonly sort: BoardSort };

const CARD_ORDER = {
  date: sql`
    CASE WHEN ${order.status} = 'Ordered' THEN ${order.releaseDate} END ASC NULLS LAST,
    CASE ${order.status} WHEN 'Shipped' THEN ${order.shippingDate} WHEN 'Owned' THEN ${order.collectionDate} END DESC NULLS LAST,
    ${order.createdAt},
    ${order.id}`,
  manual: sql`${order.manualRank} DESC, ${order.createdAt} DESC, ${order.id} DESC`,
} satisfies Record<BoardSort, SQL>;

function kanbanOrdersRead(name: string, sort: BoardSort, onBoard: SQL | undefined) {
  return prepared(`${name}_${sort}`, (tx) => {
    const place = sql<number>`ROW_NUMBER() OVER (PARTITION BY ${order.status} ORDER BY ${CARD_ORDER[sort]})`;
    const placed = tx.$with("placed").as(
      tx
        .select({ orderId: order.id, status: order.status, place: place.as("place") })
        .from(order)
        .where(and(eq(order.userId, sql.placeholder("userId")), onBoard)),
    );
    return tx
      .with(placed)
      .select({
        orderId: order.id,
        title: order.title,
        shop: order.shop,
        status: order.status,
        paid: order.paid,
        releaseDate: optionalReleaseDateOf(order.releaseDate, order.releaseDatePrecision),
        orderDate: order.orderDate,
        paymentDate: order.paymentDate,
        shippingDate: order.shippingDate,
        collectionDate: order.collectionDate,
        itemImages: joinedImagesWithRepeatsSql,
        total: orderTotal,
      })
      .from(placed)
      .innerJoin(order, eq(order.id, placed.orderId))
      .leftJoin(collection, eq(order.id, collection.orderId))
      .leftJoin(item, eq(collection.itemId, item.id))
      .where(lte(placed.place, KANBAN_COLUMN_LIMIT))
      .groupBy(order.id, placed.place)
      .orderBy(asc(placed.place));
  });
}

const kanbanOrdersReads = (name: string, onBoard: SQL | undefined) => ({
  date: kanbanOrdersRead(name, "date", onBoard),
  manual: kanbanOrdersRead(name, "manual", onBoard),
});

function columnTotalsRead(name: string, counted: SQL | undefined) {
  const totalOf = (status: OrderStatus) =>
    sql<number>`COUNT(*) FILTER (WHERE ${order.status} = ${status})`.mapWith(Number);
  return prepared(name, (tx) =>
    tx
      .select({
        columnTotals: {
          Ordered: totalOf("Ordered"),
          Shipped: totalOf("Shipped"),
          Owned: totalOf("Owned"),
        },
        orderedWithNoReleaseDate:
          sql<number>`COUNT(*) FILTER (WHERE ${order.status} = 'Ordered' AND ${order.releaseDate} IS NULL)`.mapWith(
            Number,
          ),
      })
      .from(order)
      .where(and(eq(order.userId, sql.placeholder("userId")), counted)),
  );
}

const NO_ORDERS = {
  columnTotals: { Ordered: 0, Shipped: 0, Owned: 0 },
  orderedWithNoReleaseDate: 0,
};

const boardOf = <TCard extends { readonly itemImages: readonly string[] }>(
  { sort }: BoardQuery,
  cards: readonly TCard[],
) => ({
  sort,
  orders: cards.map((card) => ({ ...card, itemImages: previewOf(card.itemImages) })),
});

const inWindow = (day: AnyPgColumn) =>
  and(gte(day, sql.placeholder("startDate")), lte(day, sql.placeholder("endDate")));

const recentlyOwned = and(
  eq(order.status, "Owned"),
  gte(order.collectionDate, sql.placeholder("ownedSince")),
);
const overviewKanbanReads = kanbanOrdersReads(
  "orders_kanban",
  or(
    and(
      eq(order.status, "Ordered"),
      lte(
        overdueFromOf(order.releaseDate, order.releaseDatePrecision),
        sql.placeholder("releasesBefore"),
      ),
    ),
    eq(order.status, "Shipped"),
    recentlyOwned,
  ),
);
const overviewTotalsRead = columnTotalsRead(
  "orders_kanban_totals",
  or(ne(order.status, "Owned"), recentlyOwned),
);

const inMonth = or(
  and(ne(order.status, "Owned"), inWindow(order.releaseDate)),
  and(eq(order.status, "Owned"), inWindow(order.collectionDate)),
);
const monthlyKanbanReads = kanbanOrdersReads("monthly_orders_kanban", inMonth);
const monthlyTotalsRead = columnTotalsRead("monthly_orders_kanban_totals", inMonth);

const ordersSummaryRead = prepared("orders_summary", (tx) =>
  tx
    .select({
      totalActiveOrderCount: sql<number>`COALESCE(${sum(
        sql`CASE WHEN ${order.status} != 'Owned'
              THEN 1 ELSE 0 END`,
      )}, 0)`.mapWith(Number),
      totalShippingAllTime:
        sql<number>`COALESCE(${sum(sql`CASE WHEN ${orderIsPaid} THEN ${order.shippingFee} ELSE 0 END`)}, 0)`.mapWith(
          Number,
        ),
      totalTaxesAllTime:
        sql<number>`COALESCE(${sum(sql`CASE WHEN ${orderIsPaid} THEN ${order.taxes} ELSE 0 END`)}, 0)`.mapWith(
          Number,
        ),
      totalDutiesAllTime:
        sql<number>`COALESCE(${sum(sql`CASE WHEN ${orderIsPaid} THEN ${order.duties} ELSE 0 END`)}, 0)`.mapWith(
          Number,
        ),
      totalTariffsAllTime:
        sql<number>`COALESCE(${sum(sql`CASE WHEN ${orderIsPaid} THEN ${order.tariffs} ELSE 0 END`)}, 0)`.mapWith(
          Number,
        ),
      totalMiscFeesAllTime:
        sql<number>`COALESCE(${sum(sql`CASE WHEN ${orderIsPaid} THEN ${order.miscFees} ELSE 0 END`)}, 0)`.mapWith(
          Number,
        ),
    })
    .from(order)
    .where(eq(order.userId, sql.placeholder("userId"))),
);

const unpaidSummaryRead = prepared("unpaid_summary", (tx) =>
  selectUnpaidCosts(tx, eq(order.userId, sql.placeholder("userId"))),
);

const monthlyOrdersRead = prepared("monthly_orders", (tx) =>
  tx
    .select({
      year: sql<number>`EXTRACT(YEAR FROM ${order.releaseDate})`.mapWith(Number),
      month: sql<number>`EXTRACT(MONTH FROM ${order.releaseDate})`.mapWith(Number),
      orderCount: count(),
    })
    .from(order)
    .where(
      and(
        eq(order.userId, sql.placeholder("userId")),
        gte(order.releaseDate, sql.placeholder("chartStart")),
        lt(order.releaseDate, sql.placeholder("chartEnd")),
      ),
    )
    .groupBy(
      sql`EXTRACT(YEAR FROM ${order.releaseDate})`,
      sql`EXTRACT(MONTH FROM ${order.releaseDate})`,
    ),
);

const releaseCalendarRead = prepared("release_calendar", (tx) =>
  tx
    .select({
      releaseId: item_release.id,
      itemId: item.id,
      itemExternalId: item.externalId,
      title: item.title,
      image: itemImageSql().as("image"),
      category: item.category,
      releaseDate: releaseDateOf(item_release.date, item_release.datePrecision),
      price: item_release.price,
      priceCurrency: item_release.priceCurrency,
    })
    .from(item_release)
    .innerJoin(item, eq(item_release.itemId, item.id))
    .where(
      and(
        gte(item_release.date, sql.placeholder("startDate")),
        lte(item_release.date, sql.placeholder("endDate")),
        exists(
          tx
            .select({ itemId: collection.itemId })
            .from(collection)
            .where(
              and(
                eq(collection.itemId, item.id),
                eq(collection.userId, sql.placeholder("userId")),
                ne(collection.status, "Owned"),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(item_release.date), asc(item.title), asc(item.id), asc(item_release.id)),
);

const monthlySummaryRead = prepared("monthly_summary", (tx) => {
  const orders = ordersReleasingInMonth(tx);
  return tx
    .select({
      orderCount: count(orders.orderId),
      unpaidOrderCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.isUnpaid})`.mapWith(Number),
      itemCount: sql<number>`COALESCE(SUM(${orders.itemCount}), 0)`.mapWith(Number),
      items: sql<number>`COALESCE(SUM(${orders.itemTotal}), 0)`.mapWith(Number),
      shipping: sql<number>`COALESCE(SUM(${orders.shippingFee}), 0)`.mapWith(Number),
      taxes: sql<number>`COALESCE(SUM(${orders.taxes}), 0)`.mapWith(Number),
      duties: sql<number>`COALESCE(SUM(${orders.duties}), 0)`.mapWith(Number),
      tariffs: sql<number>`COALESCE(SUM(${orders.tariffs}), 0)`.mapWith(Number),
      miscFees: sql<number>`COALESCE(SUM(${orders.miscFees}), 0)`.mapWith(Number),
      paidAmount: sql<number>`COALESCE(SUM(${orders.spend}), 0)`.mapWith(Number),
      unpaidAmount: sql<number>`COALESCE(SUM(${orders.unpaidCosts}), 0)`.mapWith(Number),
    })
    .from(orders);
});

const monthlyShopBreakdownRead = prepared("monthly_shop_breakdown", (tx) => {
  const orders = ordersReleasingInMonth(tx);
  const totalAmount = sql<number>`COALESCE(SUM(${orders.total}), 0)`.mapWith(Number);
  return tx
    .select({
      shopName: orders.shop,
      orderCount: count(orders.orderId),
      totalAmount,
    })
    .from(orders)
    .groupBy(orders.shop)
    .orderBy(desc(totalAmount), asc(orders.shop));
});

export const Dashboard = {
  overview: query(
    { action: "get_dashboard", failure: "Failed to get dashboard data" },
    async (scope, input: BoardQuery) => {
      const userId = scope.viewer.userId;
      const now = new Date();
      const currentYear = now.getUTCFullYear();
      const currentMonthIndex = now.getUTCMonth();
      const lastReleaseMonth = new Date(
        Date.UTC(currentYear, currentMonthIndex + RELEASE_MONTHS_AHEAD, 1),
      );
      const releasesBefore = toDateOnlyString(
        new Date(Date.UTC(currentYear, currentMonthIndex + RELEASE_MONTHS_AHEAD + 1, 1)),
      );
      const ownedSince = toDateOnlyString(
        new Date(Date.UTC(currentYear, currentMonthIndex, now.getUTCDate() - RECENTLY_OWNED_DAYS)),
      );
      const chartMonthStart = (offset: number) =>
        new Date(
          Date.UTC(currentYear, currentMonthIndex - DASHBOARD_CHART_MONTHS_BACK + offset, 1),
        );
      const chartMonths = Array.from({ length: CHART_MONTH_COUNT }, (_, offset) => {
        const start = chartMonthStart(offset);
        return { year: start.getUTCFullYear(), month: start.getUTCMonth() + 1 };
      });

      const [
        collectionStatsRows,
        categoriesOwned,
        kanbanRows,
        totalsRows,
        ordersSummaryRows,
        unpaidSummaryRows,
        monthlyOrderRows,
      ] = await Promise.all([
        scope.read(collectionStatsRead, { userId }),

        scope.read(categoriesOwnedRead, { userId }),

        scope.read(overviewKanbanReads[input.sort], {
          userId,
          releasesBefore,
          ownedSince,
        }),

        scope.read(overviewTotalsRead, { userId, ownedSince }),

        scope.read(ordersSummaryRead, {
          userId,
        }),

        scope.read(unpaidSummaryRead, { userId }),

        scope.read(monthlyOrdersRead, {
          userId,
          chartStart: toDateOnlyString(chartMonthStart(0)),
          chartEnd: toDateOnlyString(chartMonthStart(CHART_MONTH_COUNT)),
        }),
      ]);

      const collectionStats = collectionStatsRows[0] ?? {
        totalItems: 0,
        totalSpent: 0,
      };
      const { columnTotals, orderedWithNoReleaseDate } = totalsRows[0] ?? NO_ORDERS;
      const ordersSummary = ordersSummaryRows[0] ?? {
        totalActiveOrderCount: 0,
        totalShippingAllTime: 0,
        totalTaxesAllTime: 0,
        totalDutiesAllTime: 0,
        totalTariffsAllTime: 0,
        totalMiscFeesAllTime: 0,
      };
      const { unpaidOrderCount, unpaidCosts } = unpaidSummaryRows[0] ?? {
        unpaidOrderCount: 0,
        unpaidCosts: 0,
      };

      const orderCounts = new Map(
        monthlyOrderRows.map((row) => [`${row.year}-${row.month}`, row.orderCount]),
      );
      const monthlyOrders = chartMonths.map(({ year, month }) => ({
        year,
        month,
        orderCount: orderCounts.get(`${year}-${month}`) ?? 0,
      }));

      return Result.ok({
        collectionStats,
        categoriesOwned,
        ...boardOf(input, kanbanRows),
        columnTotals,
        ordered: {
          lastMonth: lastReleaseMonth.getUTCMonth() + 1,
          withNoReleaseDate: orderedWithNoReleaseDate,
        },
        ownedSince,
        ordersSummary,
        unpaidOrderCount,
        unpaidCosts,
        monthlyOrders,
      });
    },
  ),

  releaseCalendar: query(
    { action: "get_release_calendar", failure: "Failed to get release calendar data" },
    async (scope, input: MonthQuery) => {
      scope.log.set({ query: { month: input.month, year: input.year } });
      const userId = scope.viewer.userId;
      const { start: startDate, end: endDate } = getDateOnlyMonthBounds(input.year, input.month);

      const releases = await scope.read(releaseCalendarRead, {
        userId,
        startDate,
        endDate,
      });

      return Result.ok({ releaseCalendar: { releases } });
    },
  ),

  monthly: query(
    { action: "get_monthly_dashboard", failure: "Failed to get monthly dashboard data" },
    async (scope, input: MonthQuery & BoardQuery) => {
      scope.log.set({ query: { month: input.month, year: input.year } });
      const userId = scope.viewer.userId;
      const { start: startDate, end: endDate } = getDateOnlyMonthBounds(input.year, input.month);
      const params = { userId, startDate, endDate };

      const [monthlySummaryRows, shopBreakdownRows, kanbanRows, totalsRows] = await Promise.all([
        scope.read(monthlySummaryRead, params),
        scope.read(monthlyShopBreakdownRead, params),
        scope.read(monthlyKanbanReads[input.sort], params),
        scope.read(monthlyTotalsRead, params),
      ]);

      const monthlySummary = monthlySummaryRows[0] ?? {
        itemCount: 0,
        orderCount: 0,
        unpaidOrderCount: 0,
        items: 0,
        shipping: 0,
        taxes: 0,
        duties: 0,
        tariffs: 0,
        miscFees: 0,
        paidAmount: 0,
        unpaidAmount: 0,
      };
      const { items, shipping, taxes, duties, tariffs, miscFees } = monthlySummary;

      return Result.ok({
        itemCount: monthlySummary.itemCount,
        orderCount: monthlySummary.orderCount,
        unpaidOrderCount: monthlySummary.unpaidOrderCount,
        paidAmount: monthlySummary.paidAmount,
        unpaidAmount: monthlySummary.unpaidAmount,
        shopBreakdown: shopBreakdownRows,
        costBreakdown: { items, shipping, taxes, duties, tariffs, miscFees },
        ...boardOf(input, kanbanRows),
        columnTotals: (totalsRows[0] ?? NO_ORDERS).columnTotals,
      });
    },
  ),
};
