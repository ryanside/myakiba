import { collection, item, entry, entry_to_item } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  ilike,
  inArray,
  isNotNull,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import { ENTRY_CATEGORIES } from "@myakiba/contracts/shared/constants";
import type { AnalyticsSection, EntryCategory } from "@myakiba/contracts/shared/types";
import { ANALYTICS_LEADERBOARD_SIZE } from "@myakiba/contracts/analytics/schema";
import type {
  AnalyticsSectionSort,
  AnalyticsSectionSortOrder,
} from "@myakiba/contracts/analytics/schema";
import type { Page } from "@myakiba/contracts/shared/pagination";
import { Result } from "better-result";
import { paginateBy, prepared, query } from "@/domain/kernel";
import { RelatedSectionSameAsSource } from "./errors/related-section-same-as-source";
import type {
  AnalyticsSectionItemsResult,
  AnalyticsSectionRow,
  AnalyticsSectionRelationshipPreviewItem,
  AnalyticsSectionRelationshipValue,
  AnalyticsSectionRelationshipsResult,
  AnalyticsSectionResult,
  EntrySection,
} from "./model";
import { itemImageSql } from "@/lib/item-image-url";
import { itemIsPaid, itemOrderJoin, paidItemCount, paidItemPrice } from "@/lib/order-money";
import { containing, searchedText } from "@/lib/searched-text";
import { collectionItemJoin } from "@/lib/owned-item";

const RELATIONSHIP_PREVIEW_LIMIT = 3;

type SortColumn = AnyColumn | SQL | SQL.Aliased;
type SectionOrder = readonly [SortColumn, "asc" | "desc"];
type SectionOrderFields = {
  readonly name: SortColumn;
  readonly itemCount: SortColumn;
  readonly totalSpent: SortColumn;
  readonly id: SortColumn;
};

function getSectionOrderBy(
  fields: SectionOrderFields,
  sort?: AnalyticsSectionSort,
  order?: AnalyticsSectionSortOrder,
): SectionOrder[] {
  const name = sql`LOWER(${fields.name})`;
  const stableId: SectionOrder = [fields.id, "asc"];
  const stableName: SectionOrder[] = [
    [name, "asc"],
    [fields.name, "asc"],
  ];

  if (!sort || !order) {
    return [[fields.itemCount, "desc"], [fields.totalSpent, "desc"], ...stableName, stableId];
  }

  if (sort === "name") return [[name, order], [fields.name, order], stableId];

  return [[fields[sort], order], ...stableName, stableId];
}

const entryCategoryBySection = {
  artists: "Artists",
  characters: "Characters",
  origins: "Origins",
  companies: "Companies",
  classifications: "Classifications",
  events: "Events",
  materials: "Materials",
} as const satisfies Record<EntrySection, EntryCategory>;

function getSectionCollectionFilter(tx: ReadTx, section: AnalyticsSection, match: string) {
  if (section === "shops") {
    return eq(collection.shop, match);
  }

  if (section === "scales") {
    return and(eq(item.category, "Prepainted"), eq(item.scale, match));
  }

  const sourceItemIds = tx
    .select({ itemId: entry_to_item.itemId })
    .from(entry_to_item)
    .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
    .where(
      and(eq(entry_to_item.entryId, match), eq(entry.category, entryCategoryBySection[section])),
    );

  return inArray(collection.itemId, sourceItemIds);
}

function entryRankings(tx: ReadTx) {
  // Counts the links before it reads the entries, so it reads each entry once, not once per link.
  const usesOfEntry = tx
    .select({
      entryId: entry_to_item.entryId,
      itemCount: count().as("itemCount"),
      totalSpent: sql<number>`SUM(${paidItemPrice})`.mapWith(Number).as("totalSpent"),
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .innerJoin(entry_to_item, eq(collection.itemId, entry_to_item.itemId))
    .where(and(eq(collection.userId, sql.placeholder("userId")), eq(collection.status, "Owned")))
    .groupBy(entry_to_item.entryId)
    .as("analytics_entry_uses");

  const rankedEntries = tx
    .select({
      entryId: entry.id,
      name: entry.name,
      category: entry.category,
      itemCount: usesOfEntry.itemCount,
      totalSpent: usesOfEntry.totalSpent,
      uniqueOwned: sql<number>`COUNT(*) OVER (PARTITION BY ${entry.category})`
        .mapWith(Number)
        .as("uniqueOwned"),
      rankByCount: sql<number>`ROW_NUMBER() OVER (
        PARTITION BY ${entry.category}
        ORDER BY ${usesOfEntry.itemCount} DESC, ${usesOfEntry.totalSpent} DESC,
          LOWER(${entry.name}), ${entry.name}, ${entry.id}
      )`
        .mapWith(Number)
        .as("rankByCount"),
      rankBySpend: sql<number>`ROW_NUMBER() OVER (
        PARTITION BY ${entry.category}
        ORDER BY ${usesOfEntry.totalSpent} DESC, ${usesOfEntry.itemCount} DESC,
          LOWER(${entry.name}), ${entry.name}, ${entry.id}
      )`
        .mapWith(Number)
        .as("rankBySpend"),
    })
    .from(usesOfEntry)
    .innerJoin(entry, eq(entry.id, usesOfEntry.entryId))
    .where(eq(entry.ownerId, sql.placeholder("userId")))
    .as("analytics_ranked_entries");

  return tx
    .select()
    .from(rankedEntries)
    .where(
      or(
        lte(rankedEntries.rankByCount, ANALYTICS_LEADERBOARD_SIZE),
        lte(rankedEntries.rankBySpend, ANALYTICS_LEADERBOARD_SIZE),
      ),
    );
}

const entryRankingsRead = prepared("analytics_entry_rankings", entryRankings);

function shopRankings(tx: ReadTx) {
  const shopSummaryQuery = tx
    .select({
      shop: collection.shop,
      itemCount: count().as("itemCount"),
      totalSpent: sql<number>`SUM(${paidItemPrice})`.mapWith(Number).as("totalSpent"),
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .where(
      and(
        eq(collection.userId, sql.placeholder("userId")),
        eq(collection.status, "Owned"),
        not(eq(collection.shop, "")),
      ),
    )
    .groupBy(collection.shop)
    .as("analytics_shop_summary");

  return tx
    .select({
      shop: shopSummaryQuery.shop,
      itemCount: shopSummaryQuery.itemCount,
      totalSpent: shopSummaryQuery.totalSpent,
      rankByCount: sql<number>`ROW_NUMBER() OVER (
        ORDER BY ${shopSummaryQuery.itemCount} DESC, ${shopSummaryQuery.totalSpent} DESC,
          LOWER(${shopSummaryQuery.shop}), ${shopSummaryQuery.shop}
      )`,
      rankBySpend: sql<number>`ROW_NUMBER() OVER (
        ORDER BY ${shopSummaryQuery.totalSpent} DESC, ${shopSummaryQuery.itemCount} DESC,
          LOWER(${shopSummaryQuery.shop}), ${shopSummaryQuery.shop}
      )`,
    })
    .from(shopSummaryQuery);
}

const shopRankingsRead = prepared("analytics_shop_rankings", shopRankings);

function scaleRankings(tx: ReadTx) {
  const scaleSummaryQuery = tx
    .select({
      scale: sql<string>`${item.scale}`.as("scale"),
      itemCount: count().as("itemCount"),
      totalSpent: sql<number>`SUM(${paidItemPrice})`.mapWith(Number).as("totalSpent"),
    })
    .from(collection)
    .leftJoin(...itemOrderJoin)
    .innerJoin(...collectionItemJoin)
    .where(
      and(
        eq(collection.userId, sql.placeholder("userId")),
        eq(collection.status, "Owned"),
        eq(item.category, "Prepainted"),
      ),
    )
    .groupBy(item.scale)
    .as("analytics_scale_summary");

  return tx
    .select({
      scale: scaleSummaryQuery.scale,
      itemCount: scaleSummaryQuery.itemCount,
      totalSpent: scaleSummaryQuery.totalSpent,
      rankByCount: sql<number>`ROW_NUMBER() OVER (
        ORDER BY ${scaleSummaryQuery.itemCount} DESC, ${scaleSummaryQuery.totalSpent} DESC,
          LOWER(${scaleSummaryQuery.scale}), ${scaleSummaryQuery.scale}
      )`,
      rankBySpend: sql<number>`ROW_NUMBER() OVER (
        ORDER BY ${scaleSummaryQuery.totalSpent} DESC, ${scaleSummaryQuery.itemCount} DESC,
          LOWER(${scaleSummaryQuery.scale}), ${scaleSummaryQuery.scale}
      )`,
    })
    .from(scaleSummaryQuery);
}

const scaleRankingsRead = prepared("analytics_scale_rankings", scaleRankings);

type Ranked = { readonly rankByCount: number; readonly rankBySpend: number };

function leaderboards<Row extends Ranked, Shown>(
  rows: readonly Row[],
  toShown: (row: Row) => Shown,
  uniqueOwned = rows.length,
) {
  const topBy = (rank: keyof Ranked) =>
    rows
      .filter((row) => row[rank] <= ANALYTICS_LEADERBOARD_SIZE)
      .toSorted((left, right) => left[rank] - right[rank])
      .map(toShown);
  return {
    uniqueOwned,
    topByCount: topBy("rankByCount"),
    topBySpend: topBy("rankBySpend"),
  };
}

function rankAnalytics(
  entryRows: Awaited<ReturnType<typeof entryRankings>>,
  shopRows: Awaited<ReturnType<typeof shopRankings>>,
  scaleRows: Awaited<ReturnType<typeof scaleRankings>>,
) {
  return {
    entries: ENTRY_CATEGORIES.map((category) => {
      const ranked = entryRows.filter((row) => row.category === category);
      return {
        category,
        ...leaderboards(
          ranked,
          ({ entryId, name, itemCount, totalSpent }) => ({ entryId, name, itemCount, totalSpent }),
          ranked[0]?.uniqueOwned ?? 0,
        ),
      };
    }),
    shops: leaderboards(shopRows, ({ shop, itemCount, totalSpent }) => ({
      shop,
      itemCount,
      totalSpent,
    })),
    scales: leaderboards(scaleRows, ({ scale, itemCount, totalSpent }) => ({
      scale,
      itemCount,
      totalSpent,
    })),
  };
}

async function getSectionAnalytics(
  tx: ReadTx,
  userId: string,
  section: AnalyticsSection,
  limit: number,
  offset: number,
  search?: string,
  sort?: AnalyticsSectionSort,
  order?: AnalyticsSectionSortOrder,
): Promise<AnalyticsSectionResult> {
  const trimmedSearch = search?.trim();
  let page: Page<AnalyticsSectionRow> & {
    readonly totalItemCount: number;
    readonly totalPaidItemCount: number;
    readonly totalSpent: number;
  };

  if (section === "shops" || section === "scales") {
    const sums = {
      itemCount: count().as("itemCount"),
      paidItemCount: sql<number>`${paidItemCount}`.mapWith(Number).as("paidItemCount"),
      totalSpent: sql<number>`COALESCE(SUM(${paidItemPrice}), 0)`.mapWith(Number).as("totalSpent"),
    };
    const id = sql<string | null>`NULL`.as("id");
    const owned = and(eq(collection.userId, userId), eq(collection.status, "Owned"));
    const summary =
      section === "shops"
        ? tx
            .select({ id, name: collection.shop, ...sums })
            .from(collection)
            .leftJoin(...itemOrderJoin)
            .where(
              and(
                owned,
                not(eq(collection.shop, "")),
                trimmedSearch ? ilike(collection.shop, containing(trimmedSearch)) : undefined,
              ),
            )
            .groupBy(collection.shop)
            .as("analytics_shops_page_summary")
        : tx
            .select({ id, name: sql<string>`${item.scale}`.as("name"), ...sums })
            .from(collection)
            .leftJoin(...itemOrderJoin)
            .innerJoin(...collectionItemJoin)
            .where(
              and(
                owned,
                eq(item.ownerId, userId),
                eq(item.category, "Prepainted"),
                trimmedSearch ? ilike(item.scale, containing(trimmedSearch)) : undefined,
              ),
            )
            .groupBy(item.scale)
            .as("analytics_scales_page_summary");

    page = await paginateBy(
      { limit, offset },
      {
        select: {
          id: summary.id,
          name: summary.name,
          itemCount: summary.itemCount,
          totalSpent: summary.totalSpent,
        },
        rows: (fields) => tx.select(fields).from(summary).$dynamic(),
        orderBy: getSectionOrderBy(summary, sort, order),
        totals: {
          totalItemCount: { sum: summary.itemCount },
          totalPaidItemCount: { sum: summary.paidItemCount },
          totalSpent: { sum: summary.totalSpent },
        },
      },
    );
  } else {
    const entryFilters = and(
      eq(collection.userId, userId),
      eq(collection.status, "Owned"),
      eq(entry.ownerId, userId),
      eq(entry.category, entryCategoryBySection[section]),
      trimmedSearch
        ? ilike(searchedText(entry.name, trimmedSearch), containing(trimmedSearch))
        : undefined,
    );

    // Read once for the rows and the totals.
    const links = tx.$with("analytics_entry_links").as(
      tx
        .select({
          entryId: entry.id,
          name: entry.name,
          collectionId: sql<string>`${collection.id}`.as("collection_id"),
          price: paidItemPrice.as("price"),
          paid: sql<boolean>`${itemIsPaid}`.as("paid"),
        })
        .from(collection)
        .leftJoin(...itemOrderJoin)
        .innerJoin(entry_to_item, eq(collection.itemId, entry_to_item.itemId))
        .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
        .where(entryFilters),
    );

    const entrySummary = tx
      .select({
        id: links.entryId,
        name: links.name,
        itemCount: count().as("itemCount"),
        totalSpent: sql<number>`COALESCE(SUM(${links.price}), 0)`.mapWith(Number).as("totalSpent"),
      })
      .from(links)
      .groupBy(links.entryId, links.name)
      .as("analytics_entries_page_summary");

    // An item with two of these entries is in both rows, so the rows cannot add up to its totals.
    const matchedCollections = tx
      .selectDistinct({ id: links.collectionId, price: links.price, paid: links.paid })
      .from(links)
      .as("analytics_entry_matched_collections");
    const matchedTotals = tx
      .select({
        itemCount: count().as("matchedItemCount"),
        paidItemCount: sql<number>`COUNT(*) FILTER (WHERE ${matchedCollections.paid})`.as(
          "matchedPaidItemCount",
        ),
        spent: sql<number>`COALESCE(SUM(${matchedCollections.price}), 0)`.as("matchedSpent"),
      })
      .from(matchedCollections)
      .as("analytics_entry_matched_totals");

    page = await paginateBy(
      { limit, offset },
      {
        select: {
          id: entrySummary.id,
          name: entrySummary.name,
          itemCount: entrySummary.itemCount,
          totalSpent: entrySummary.totalSpent,
        },
        rows: (fields) =>
          tx.with(links).select(fields).from(entrySummary).crossJoin(matchedTotals).$dynamic(),
        orderBy: getSectionOrderBy(entrySummary, sort, order),
        totals: {
          totalItemCount: { value: matchedTotals.itemCount },
          totalPaidItemCount: { value: matchedTotals.paidItemCount },
          totalSpent: { value: matchedTotals.spent },
        },
      },
    );
  }

  const { totalCount, totalItemCount, totalPaidItemCount, totalSpent } = page;
  return {
    totalCount,
    kpis: {
      uniqueCount: totalCount,
      totalItemCount,
      totalSpent,
      averageSpent: totalPaidItemCount === 0 ? 0 : totalSpent / totalPaidItemCount,
    },
    rows: page.items,
  };
}

async function getSectionItems(
  tx: ReadTx,
  userId: string,
  section: AnalyticsSection,
  match: string,
  limit: number,
  offset: number,
): Promise<AnalyticsSectionItemsResult> {
  const sourceFilter = getSectionCollectionFilter(tx, section, match);

  const matchedItems = tx
    .select({
      id: item.id,
      externalId: item.externalId,
      title: item.title,
      image: itemImageSql().as("image"),
    })
    .from(collection)
    .innerJoin(...collectionItemJoin)
    .where(and(eq(collection.userId, userId), eq(collection.status, "Owned"), sourceFilter))
    .as("analytics_section_items");

  const page = await paginateBy(
    { limit, offset },
    {
      select: {
        id: matchedItems.id,
        externalId: matchedItems.externalId,
        title: matchedItems.title,
        image: matchedItems.image,
      },
      rows: (fields) => tx.select(fields).from(matchedItems).$dynamic(),
      orderBy: [
        [sql`LOWER(${matchedItems.title})`, "asc"],
        [matchedItems.id, "asc"],
      ],
    },
  );

  return page;
}

async function getSectionRelationships(
  tx: ReadTx,
  userId: string,
  section: AnalyticsSection,
  match: string,
  relatedSection: AnalyticsSection,
  limit: number,
  offset: number,
): Promise<AnalyticsSectionRelationshipsResult> {
  const sourceFilter = getSectionCollectionFilter(tx, section, match);

  const matchedCollections = tx
    .select({
      collectionId: sql<string>`${collection.id}`.as("collection_id"),
      itemId: item.id,
      externalId: item.externalId,
      title: item.title,
      image: itemImageSql().as("image"),
      category: item.category,
      scale: item.scale,
      shop: collection.shop,
    })
    .from(collection)
    .innerJoin(...collectionItemJoin)
    .where(and(eq(collection.userId, userId), eq(collection.status, "Owned"), sourceFilter))
    .as("analytics_relationship_matched_collections");

  const summarize = () => {
    const itemCount = countDistinct(matchedCollections.collectionId).as("itemCount");
    if (relatedSection === "shops") {
      return tx
        .select({ id: sql<string | null>`NULL`.as("id"), name: matchedCollections.shop, itemCount })
        .from(matchedCollections)
        .where(not(eq(matchedCollections.shop, "")))
        .groupBy(matchedCollections.shop)
        .as("analytics_shop_relationship_summary");
    }
    if (relatedSection === "scales") {
      return tx
        .select({
          id: sql<string | null>`NULL`.as("id"),
          name: matchedCollections.scale,
          itemCount,
        })
        .from(matchedCollections)
        .where(eq(matchedCollections.category, "Prepainted"))
        .groupBy(matchedCollections.scale)
        .as("analytics_scale_relationship_summary");
    }
    return tx
      .select({ id: entry.id, name: entry.name, itemCount })
      .from(matchedCollections)
      .innerJoin(entry_to_item, eq(matchedCollections.itemId, entry_to_item.itemId))
      .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
      .where(eq(entry.category, entryCategoryBySection[relatedSection]))
      .groupBy(entry.id, entry.name)
      .as("analytics_entry_relationship_summary");
  };
  const summary = summarize();
  const page: Page<Omit<AnalyticsSectionRelationshipValue, "previewItems">> = await paginateBy(
    { limit, offset },
    {
      select: { id: summary.id, name: summary.name, itemCount: summary.itemCount },
      rows: (fields) => tx.select(fields).from(summary).$dynamic(),
      orderBy: [
        [summary.itemCount, "desc"],
        [sql`LOWER(${summary.name})`, "asc"],
        [summary.name, "asc"],
        [summary.id, "asc"],
      ],
    },
  );
  const relationshipRows = page.items;

  const previewItemsByRelationship = new Map<string, AnalyticsSectionRelationshipPreviewItem[]>();

  if (relationshipRows.length > 0) {
    const previewCandidates = () => {
      const candidate = {
        id: matchedCollections.itemId,
        externalId: matchedCollections.externalId,
        title: matchedCollections.title,
        image: matchedCollections.image,
      };
      if (relatedSection === "shops" || relatedSection === "scales") {
        const key = relatedSection === "shops" ? matchedCollections.shop : matchedCollections.scale;
        const names = relationshipRows.map((row) => row.name);
        return tx
          .selectDistinct({ key: sql<string>`${key}`.as("key"), ...candidate })
          .from(matchedCollections)
          .where(
            and(
              relatedSection === "scales"
                ? eq(matchedCollections.category, "Prepainted")
                : undefined,
              inArray(key, names),
              isNotNull(matchedCollections.image),
            ),
          )
          .as("analytics_relationship_preview_candidates");
      }
      const relationshipIds = relationshipRows.flatMap((row) => (row.id ? [row.id] : []));
      return tx
        .selectDistinct({ key: sql<string>`${entry_to_item.entryId}`.as("key"), ...candidate })
        .from(matchedCollections)
        .innerJoin(entry_to_item, eq(matchedCollections.itemId, entry_to_item.itemId))
        .where(
          and(inArray(entry_to_item.entryId, relationshipIds), isNotNull(matchedCollections.image)),
        )
        .as("analytics_relationship_preview_candidates");
    };
    const candidates = previewCandidates();

    const ranked = tx
      .select({
        key: candidates.key,
        id: candidates.id,
        externalId: candidates.externalId,
        title: candidates.title,
        image: candidates.image,
        rank: sql<number>`(ROW_NUMBER() OVER (
            PARTITION BY ${candidates.key}
            ORDER BY LOWER(${candidates.title}), ${candidates.id}
          ))::integer`.as("rank"),
      })
      .from(candidates)
      .as("analytics_ranked_relationship_previews");

    const previewRows = await tx
      .select()
      .from(ranked)
      .where(lte(ranked.rank, RELATIONSHIP_PREVIEW_LIMIT))
      .orderBy(asc(ranked.key), asc(ranked.rank));

    for (const { key, id, externalId, title, image } of previewRows) {
      if (image === null) continue;
      const previewItems = previewItemsByRelationship.get(key) ?? [];
      previewItems.push({ id, externalId, title, image });
      previewItemsByRelationship.set(key, previewItems);
    }
  }

  return {
    section: relatedSection,
    items: relationshipRows.map(({ id, name, itemCount }) => ({
      id,
      name,
      itemCount,
      previewItems: previewItemsByRelationship.get(id ?? name) ?? [],
    })),
    totalCount: page.totalCount,
  };
}

type SectionInput = { readonly sectionName: AnalyticsSection };

export const Analytics = {
  overview: query(
    { action: "analytics.overview", failure: "Failed to get analytics" },
    async (scope) => {
      const userId = scope.viewer.userId;
      const [entryRows, shopRows, scaleRows] = await Promise.all([
        scope.read(entryRankingsRead, { userId }),
        scope.read(shopRankingsRead, { userId }),
        scope.read(scaleRankingsRead, { userId }),
      ]);
      const analytics = rankAnalytics(entryRows, shopRows, scaleRows);
      return Result.ok({ analytics });
    },
  ),

  section: query(
    { action: "analytics.section", failure: "Failed to get analytics section" },
    async (
      scope,
      input: SectionInput & {
        readonly limit: number;
        readonly offset: number;
        readonly search?: string;
        readonly sort?: AnalyticsSectionSort;
        readonly order?: AnalyticsSectionSortOrder;
      },
    ) => {
      scope.log.set({ analytics: { section: input.sectionName } });
      const analytics = await getSectionAnalytics(
        scope.tx,
        scope.viewer.userId,
        input.sectionName,
        input.limit,
        input.offset,
        input.search,
        input.sort,
        input.order,
      );
      scope.log.set({
        analytics: {
          section: input.sectionName,
          resultCount: analytics.rows.length,
          totalCount: analytics.totalCount,
        },
      });
      return Result.ok({ analytics });
    },
  ),

  sectionItems: query(
    { action: "analytics.section_items", failure: "Failed to get analytics section items" },
    async (
      scope,
      input: SectionInput & {
        readonly match: string;
        readonly limit: number;
        readonly offset: number;
      },
    ) => {
      scope.log.set({ analytics: { section: input.sectionName, match: input.match } });
      const items = await getSectionItems(
        scope.tx,
        scope.viewer.userId,
        input.sectionName,
        input.match,
        input.limit,
        input.offset,
      );
      scope.log.set({
        analytics: {
          section: input.sectionName,
          match: input.match,
          resultCount: items.items.length,
          totalCount: items.totalCount,
        },
      });
      return Result.ok(items);
    },
  ),

  sectionRelationships: query(
    {
      action: "analytics.section_relationships",
      failure: "Failed to get analytics section relationships",
    },
    async (
      scope,
      input: SectionInput & {
        readonly match: string;
        readonly relatedSection: AnalyticsSection;
        readonly limit: number;
        readonly offset: number;
      },
    ) => {
      if (input.sectionName === input.relatedSection) {
        return Result.err(new RelatedSectionSameAsSource());
      }

      const analytics = {
        section: input.sectionName,
        relatedSection: input.relatedSection,
        match: input.match,
      };
      scope.log.set({ analytics });
      const relationships = await getSectionRelationships(
        scope.tx,
        scope.viewer.userId,
        input.sectionName,
        input.match,
        input.relatedSection,
        input.limit,
        input.offset,
      );
      scope.log.set({
        analytics: {
          ...analytics,
          resultCount: relationships.items.length,
          totalCount: relationships.totalCount,
        },
      });
      return Result.ok(relationships);
    },
  ),
};
