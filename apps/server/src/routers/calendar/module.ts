import { and, asc, eq, exists, gte, isNotNull, lte, sql } from "drizzle-orm";
import type { SQLWrapper } from "drizzle-orm";
import { collection, item, item_release, order, wishlistItem } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import { getDateOnlyMonthBounds } from "@myakiba/utils/date-only";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { Result } from "better-result";
import { query } from "@/domain/kernel";
import { CALENDAR_FIRST_YEAR, MONTH_COVERS } from "@myakiba/contracts/calendar/schema";
import type {
  CalendarMoneyQuery,
  CalendarMonth,
  CalendarMonthsQuery,
  CalendarMonthSummary,
  CalendarQuery,
} from "@myakiba/contracts/calendar/schema";
import { itemImageSql } from "@/lib/item-image-url";
import { latestRelease } from "@/lib/latest-release";
import {
  itemIsPaid,
  itemOrderJoin,
  orderItemsJoin,
  orderTotal,
  selectOrderTotals,
} from "@/lib/order-money";
import { releaseDateOf } from "@/lib/release-date";

/** The Calendar's first month, so a date typed as year 27 cannot name a month it cannot open. */
const CALENDAR_FIRST_DAY = getDateOnlyMonthBounds(CALENDAR_FIRST_YEAR, 1).start;

function releasesIn({ month, year }: CalendarMonth) {
  const { start, end } = getDateOnlyMonthBounds(year, month);
  return and(gte(item_release.date, start), lte(item_release.date, end));
}

const isPaid = (column: SQLWrapper, paid: boolean | undefined) =>
  paid === undefined ? undefined : eq(column, paid);

const ownOrders = (userId: string, paid: boolean | undefined) =>
  and(eq(order.userId, userId), isPaid(order.paid, paid));

function ordersReleasingIn(userId: string, { month, year, paid }: CalendarMoneyQuery) {
  const { start, end } = getDateOnlyMonthBounds(year, month);
  return and(ownOrders(userId, paid), gte(order.releaseDate, start), lte(order.releaseDate, end));
}

const ownReleases = (tx: ReadTx, userId: string, paid: boolean | undefined) =>
  exists(
    tx
      .select({ collectionId: collection.id })
      .from(collection)
      .leftJoin(...itemOrderJoin)
      .where(
        and(
          eq(collection.userId, userId),
          eq(collection.itemId, item.id),
          eq(collection.releaseId, item_release.id),
          isPaid(itemIsPaid, paid),
        ),
      ),
  );

const releaseCard = {
  id: sql<string>`${item_release.id}::text`.as("id"),
  orderId: sql<string | null>`NULL::text`.as("order_id"),
  date: sql<string>`${item_release.date}`.as("date"),
  title: sql<string>`${item.title}`.as("title"),
  image: sql<string | null>`${itemImageSql()}`.as("image"),
  hasPicture: sql<boolean>`${itemImageSql()} IS NOT NULL`.as("has_picture"),
};

function ownCards(tx: ReadTx, userId: string, { view, paid }: CalendarMonthsQuery) {
  if (view === "items") {
    return tx
      .select(releaseCard)
      .from(item_release)
      .innerJoin(item, eq(item_release.itemId, item.id))
      .where(ownReleases(tx, userId, paid));
  }
  const pictures = tx
    .select({ id: collection.id })
    .from(collection)
    .innerJoin(item, eq(collection.itemId, item.id))
    .where(
      and(
        orderItemsJoin[1],
        // Without the owner, Postgres reads every collector's rows to answer this.
        eq(collection.userId, userId),
        eq(item.ownerId, userId),
        sql`${itemImageSql()} IS NOT NULL`,
      ),
    );
  return tx
    .select({
      id: sql<string>`${order.id}`.as("id"),
      orderId: sql<string | null>`${order.id}`.as("order_id"),
      date: sql<string>`${order.releaseDate}`.as("date"),
      title: sql<string>`${order.title}`.as("title"),
      image: sql<string | null>`NULL::text`.as("image"),
      hasPicture: sql<boolean>`${exists(pictures)}`.as("has_picture"),
    })
    .from(order)
    .where(and(ownOrders(userId, paid), isNotNull(order.releaseDate)));
}

function shownCards(tx: ReadTx, userId: string, input: CalendarMonthsQuery) {
  const own = ownCards(tx, userId, input);
  if (!input.wishlist) return own.as("cards");
  return own
    .union(
      tx
        .select(releaseCard)
        .from(wishlistItem)
        .innerJoin(item, eq(wishlistItem.itemId, item.id))
        .innerJoin(item_release, eq(item_release.itemId, item.id))
        .where(eq(wishlistItem.userId, userId)),
    )
    .as("cards");
}

export const Calendar = {
  items: query(
    { action: "calendar.get", internalErrorMessage: "Failed to get calendar items" },
    async (scope, input: CalendarQuery) => {
      scope.log.set({ calendar: { view: input.view, month: input.month, year: input.year } });

      const items = await scope.pool
        .select({
          releaseId: item_release.id,
          itemId: item.id,
          itemExternalId: item.externalId,
          title: item.title,
          image: itemImageSql().as("image"),
          category: item.category,
          price: item_release.price,
          priceCurrency: item_release.priceCurrency,
          releaseDate: releaseDateOf(item_release.date, item_release.datePrecision),
        })
        .from(item_release)
        .innerJoin(item, eq(item_release.itemId, item.id))
        .where(and(releasesIn(input), ownReleases(scope.pool, scope.viewer.userId, input.paid)))
        .orderBy(asc(item_release.date), asc(item.title), asc(item.id), asc(item_release.id));

      scope.log.set({ calendar: { resultCount: items.length } });
      const result = { view: "items" as const, month: input.month, year: input.year, items };
      return Result.ok(result);
    },
  ),

  orders: query(
    { action: "calendar.get", internalErrorMessage: "Failed to get calendar orders" },
    async (scope, input: CalendarQuery) => {
      scope.log.set({ calendar: { view: input.view, month: input.month, year: input.year } });

      const rows = await scope.pool
        .select({
          orderId: order.id,
          title: order.title,
          shop: order.shop,
          status: order.status,
          paid: order.paid,
          releaseDate: releaseDateOf(order.releaseDate, order.releaseDatePrecision),
          itemCount: sql<number>`COUNT(${collection.id})`.mapWith(Number),
          images: orderPreviewImagesSql,
          total: orderTotal,
        })
        .from(order)
        .leftJoin(...orderItemsJoin)
        .where(ordersReleasingIn(scope.viewer.userId, input))
        .groupBy(order.id)
        .orderBy(asc(order.releaseDate), asc(order.title), asc(order.id));

      const orders = rows.map((row) => ({ ...row, images: row.images.slice(0, 4) }));
      scope.log.set({ calendar: { resultCount: orders.length } });
      const result = { view: "orders" as const, month: input.month, year: input.year, orders };
      return Result.ok(result);
    },
  ),

  money: query(
    { action: "calendar.money.get", internalErrorMessage: "Failed to get the month's costs" },
    async (scope, input: CalendarMoneyQuery) => {
      scope.log.set({ calendar: { month: input.month, year: input.year } });
      const [totals] = await selectOrderTotals(
        scope.pool,
        ordersReleasingIn(scope.viewer.userId, input),
      );
      return Result.ok(totals ?? { orderCount: 0, orderTotal: 0, unpaidCosts: 0 });
    },
  ),

  months: query(
    { action: "calendar.months.get", internalErrorMessage: "Failed to get calendar months" },
    async (scope, input: CalendarMonthsQuery) => {
      scope.log.set({ calendar: { view: input.view } });
      const cards = shownCards(scope.pool, scope.viewer.userId, input);
      const firstDay = (date: SQLWrapper) => sql`DATE_TRUNC('month', ${date}::timestamp)`;
      const ranked = scope.pool
        .select({
          orderId: cards.orderId,
          image: cards.image,
          firstDay: firstDay(cards.date).as("first_day"),
          cover:
            sql<number>`CASE WHEN ${cards.hasPicture} THEN ROW_NUMBER() OVER (PARTITION BY ${firstDay(cards.date)} ORDER BY ${cards.hasPicture} DESC, ${cards.date}, ${cards.title}, ${cards.id}) END`.as(
              "cover",
            ),
        })
        .from(cards)
        .where(gte(cards.date, CALENDAR_FIRST_DAY))
        .as("ranked");
      const isCover = lte(ranked.cover, MONTH_COVERS);

      const months: CalendarMonthSummary[] = await scope.pool
        .select({
          year: sql<number>`EXTRACT(YEAR FROM ${ranked.firstDay})::int`,
          month: sql<number>`EXTRACT(MONTH FROM ${ranked.firstDay})::int`,
          count: sql<number>`COUNT(*)`.mapWith(Number),
          images: sql<
            string[]
          >`COALESCE(ARRAY_AGG(COALESCE(${ranked.image}, (${orderPreviewImagesSql})[1]) ORDER BY ${ranked.cover}) FILTER (WHERE ${isCover}), '{}')`,
        })
        .from(ranked)
        .leftJoin(
          order,
          and(eq(order.id, ranked.orderId), eq(order.userId, scope.viewer.userId), isCover),
        )
        .groupBy(ranked.firstDay)
        .orderBy(asc(ranked.firstDay));

      scope.log.set({ calendar: { resultCount: months.length } });
      return Result.ok(months);
    },
  ),

  wishlist: query(
    { action: "calendar.wishlist.get", internalErrorMessage: "Failed to get Wishlist releases" },
    async (scope, input: CalendarMonth) => {
      scope.log.set({ calendar: { month: input.month, year: input.year } });
      const priced = latestRelease(scope.pool);

      const releases = await scope.pool
        .select({
          releaseId: item_release.id,
          itemId: item.id,
          itemExternalId: item.externalId,
          title: item.title,
          image: itemImageSql().as("image"),
          category: item.category,
          price: priced.price,
          priceCurrency: priced.priceCurrency,
          releaseDate: releaseDateOf(item_release.date, item_release.datePrecision),
        })
        .from(wishlistItem)
        .innerJoin(item, eq(wishlistItem.itemId, item.id))
        .innerJoin(item_release, eq(item_release.itemId, item.id))
        .leftJoinLateral(priced, eq(priced.id, item_release.id))
        .where(and(eq(wishlistItem.userId, scope.viewer.userId), releasesIn(input)))
        .orderBy(asc(item_release.date), asc(item.title), asc(item.id), asc(item_release.id));

      scope.log.set({ calendar: { resultCount: releases.length } });
      return Result.ok(releases);
    },
  ),
};
