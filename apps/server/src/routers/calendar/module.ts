import { and, asc, eq, exists, gte, lte, sql } from "drizzle-orm";
import { collection, item, item_release, order, wishlistItem } from "@myakiba/db/schema/figure";
import { getDateOnlyMonthBounds } from "@myakiba/utils/date-only";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { Result } from "better-result";
import { query } from "@/domain/kernel";
import type { CalendarMoneyQuery, CalendarMonth, CalendarQuery } from "./model";
import { itemImageSql } from "@/lib/item-image-url";
import { latestRelease } from "@/lib/latest-release";
import { itemIsPaid, itemOrderJoin, orderTotal, selectOrderTotals } from "@/lib/order-money";
import { releaseDateOf } from "@/lib/release-date";

function releasesIn({ month, year }: CalendarMonth) {
  const { start, end } = getDateOnlyMonthBounds(year, month);
  return and(gte(item_release.date, start), lte(item_release.date, end));
}

function ordersReleasingIn(userId: string, { month, year, paid }: CalendarMoneyQuery) {
  const { start, end } = getDateOnlyMonthBounds(year, month);
  return and(
    eq(order.userId, userId),
    gte(order.releaseDate, start),
    lte(order.releaseDate, end),
    paid === undefined ? undefined : eq(order.paid, paid),
  );
}

export const Calendar = {
  items: query(
    { action: "calendar.get", failure: "Failed to get calendar items" },
    async (scope, input: CalendarQuery) => {
      scope.log.set({ calendar: { view: input.view, month: input.month, year: input.year } });

      const items = await scope.tx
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
        .where(
          and(
            releasesIn(input),
            exists(
              scope.tx
                .select({ collectionId: collection.id })
                .from(collection)
                .leftJoin(...itemOrderJoin)
                .where(
                  and(
                    eq(collection.userId, scope.viewer.userId),
                    eq(collection.itemId, item.id),
                    eq(collection.releaseId, item_release.id),
                    input.paid === undefined ? undefined : eq(itemIsPaid, input.paid),
                  ),
                ),
            ),
          ),
        )
        .orderBy(asc(item_release.date), asc(item.title), asc(item.id), asc(item_release.id));

      scope.log.set({ calendar: { resultCount: items.length } });
      const result = { view: "items" as const, month: input.month, year: input.year, items };
      return Result.ok(result);
    },
  ),

  orders: query(
    { action: "calendar.get", failure: "Failed to get calendar orders" },
    async (scope, input: CalendarQuery) => {
      scope.log.set({ calendar: { view: input.view, month: input.month, year: input.year } });

      const rows = await scope.tx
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
        .leftJoin(collection, eq(order.id, collection.orderId))
        .where(ordersReleasingIn(scope.viewer.userId, input))
        .groupBy(
          order.id,
          order.title,
          order.shop,
          order.status,
          order.paid,
          order.releaseDate,
          order.releaseDatePrecision,
          order.shippingFee,
          order.taxes,
          order.duties,
          order.tariffs,
          order.miscFees,
        )
        .orderBy(asc(order.releaseDate), asc(order.title), asc(order.id));

      const orders = rows.map((row) => ({ ...row, images: row.images.slice(0, 4) }));
      scope.log.set({ calendar: { resultCount: orders.length } });
      const result = { view: "orders" as const, month: input.month, year: input.year, orders };
      return Result.ok(result);
    },
  ),

  money: query(
    { action: "calendar.money.get", failure: "Failed to get the month's costs" },
    async (scope, input: CalendarMoneyQuery) => {
      scope.log.set({ calendar: { month: input.month, year: input.year } });
      const [totals] = await selectOrderTotals(
        scope.tx,
        ordersReleasingIn(scope.viewer.userId, input),
      );
      return Result.ok(totals ?? { orderCount: 0, orderTotal: 0, unpaidCosts: 0 });
    },
  ),

  wishlist: query(
    { action: "calendar.wishlist.get", failure: "Failed to get Wishlist releases" },
    async (scope, input: CalendarMonth) => {
      scope.log.set({ calendar: { month: input.month, year: input.year } });
      const priced = latestRelease(scope.tx);

      const releases = await scope.tx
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
        // The Wishlist prices only an Item's latest release, so an earlier one shows no price.
        .leftJoinLateral(priced, eq(priced.id, item_release.id))
        .where(and(eq(wishlistItem.userId, scope.viewer.userId), releasesIn(input)))
        .orderBy(asc(item_release.date), asc(item.title), asc(item.id), asc(item_release.id));

      scope.log.set({ calendar: { resultCount: releases.length } });
      return Result.ok(releases);
    },
  ),
};
