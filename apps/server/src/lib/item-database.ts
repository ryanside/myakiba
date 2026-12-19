import { Result, panic } from "better-result";
import { and, asc, count, eq, inArray, isNotNull, sql } from "drizzle-orm";
import {
  advanceOrderReleaseDatesForCollectionItems,
  lockCollectionItemsAfterTheirOrders,
} from "@myakiba/db/order-release-date";
import {
  collection,
  entry,
  entry_to_item,
  item,
  item_release,
  picture as ledger,
} from "@myakiba/db/schema/figure";
import type { ReadTx, Tx } from "@myakiba/db/tx";
import type { MfcItemId } from "@myakiba/mfc/page";
import type { MfcEntryLink, MfcItemPage } from "@myakiba/mfc/parse";
import type { Viewer } from "@/domain/viewer";
import { ItemDatabaseFull } from "@/lib/errors/item-database-full";
import { ItemNotFound } from "@/lib/errors/item-not-found";
import { MfcItemNotPersisted } from "@/lib/errors/mfc-item-not-persisted";
import { itemFields, linksInLockOrder, releaseKey, storedPercentage } from "@/lib/item-details";
import type { PictureOutcome, SavedPicture } from "@/lib/item-images";
import { buildReleasePlan } from "@/lib/release-plan";
import type { ReleasePlan } from "@/lib/release-plan";

const PICTURE_QUOTA_BYTES = 2 * 1024 ** 3;

const MAX_ITEMS_PER_ACCOUNT = 20_000;

export async function findMfcItem(
  tx: ReadTx,
  viewer: Viewer,
  id: MfcItemId,
): Promise<string | undefined> {
  const [found] = await tx
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.ownerId, viewer.userId), eq(item.source, "mfc"), eq(item.externalId, id)));
  return found?.id;
}

function lockItemDatabase(tx: Tx, viewer: Viewer) {
  return tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`items:${viewer.userId}`}, 0))`,
  );
}

export async function itemDatabaseIsFull(tx: ReadTx, viewer: Viewer): Promise<boolean> {
  const [held] = await tx
    .select({ items: count() })
    .from(item)
    .where(eq(item.ownerId, viewer.userId));
  return (held?.items ?? 0) >= MAX_ITEMS_PER_ACCOUNT;
}

/**
 * Records a picture in the owner's ledger before it is stored, unless it would take the owner's
 * ledger past the quota. A key the owner already recorded counts once, and its `reserved_at` is
 * stamped again. Rows stay when an Item stops showing the picture, so the ledger bounds what an
 * account stores.
 */
export async function reservePicture(
  tx: Tx,
  viewer: Viewer,
  { key, bytes }: { readonly key: string; readonly bytes: number },
): Promise<"reserved" | "over_quota"> {
  await lockItemDatabase(tx, viewer);
  const [recorded] = await tx
    .select({
      used: sql<number>`coalesce(sum(${ledger.bytes}), 0)`.mapWith(Number),
      held: sql<boolean>`coalesce(bool_or(${ledger.key} = ${key}), false)`,
    })
    .from(ledger)
    .where(eq(ledger.ownerId, viewer.userId));
  if (!recorded) panic(`An aggregate over ${viewer.userId}'s picture ledger returned no row`);
  if (!recorded.held && recorded.used + bytes > PICTURE_QUOTA_BYTES) return "over_quota";
  await tx
    .insert(ledger)
    .values({ ownerId: viewer.userId, key, bytes })
    .onConflictDoUpdate({ target: [ledger.ownerId, ledger.key], set: { reservedAt: sql`now()` } });
  return "reserved";
}

type ShownPicture = { readonly legacyImageUrl: null; readonly imageKey: string } | null;

type ToShow = { readonly shown: ShownPicture; readonly outcome: PictureOutcome };

function pictureToShow(picture: SavedPicture | null): ToShow {
  if (picture === null) return { shown: null, outcome: "absent" };
  if (picture.kind === "rejected") {
    return { shown: null, outcome: picture.reason === "over_quota" ? "over_quota" : "rejected" };
  }
  return { shown: { legacyImageUrl: null, imageKey: picture.key }, outcome: "stored" };
}

function releaseRows(itemId: string, page: MfcItemPage) {
  const unique = new Map(page.releases.map((release) => [releaseKey(release), release]));
  return [...unique].map(([key, { date, ...release }]) => ({
    key,
    row: {
      id: crypto.randomUUID(),
      itemId,
      date: date.start,
      datePrecision: date.precision,
      ...release,
    },
  }));
}

async function linkEntries(
  tx: Tx,
  ownerId: string,
  itemId: string,
  page: MfcItemPage,
): Promise<void> {
  const links = linksInLockOrder(page);
  if (links.length === 0) return;
  const entries = await tx
    .insert(entry)
    .values(
      links.map((link) => ({
        ownerId,
        externalId: link.externalId,
        source: "mfc" as const,
        category: link.category,
        name: link.name,
      })),
    )
    .onConflictDoUpdate({
      target: [entry.ownerId, entry.source, entry.externalId],
      set: { name: sql`excluded.name`, category: sql`excluded.category`, updatedAt: new Date() },
    })
    .returning({ id: entry.id, externalId: entry.externalId });
  const entryIds = new Map(entries.map((row) => [row.externalId, row.id]));
  await tx.insert(entry_to_item).values(
    links.map((link) => {
      const entryId = entryIds.get(link.externalId);
      if (!entryId) {
        panic(
          `Entry ${link.externalId} was not returned by its upsert while linking item ${itemId}`,
        );
      }
      return {
        ownerId,
        entryId,
        itemId,
        role: link.roles[0] ?? "",
        roles: [...link.roles],
        sourceLabel: link.sourceLabel,
        materialPercentage: link.materialPercentage,
      };
    }),
  );
}

async function createMfcItemIfAbsent(
  tx: Tx,
  ownerId: string,
  page: MfcItemPage,
  shown: ShownPicture,
): Promise<string | undefined> {
  const [created] = await tx
    .insert(item)
    .values({
      ownerId,
      externalId: page.mfcItemId,
      source: "mfc",
      ...itemFields(page),
      legacyImageUrl: null,
      imageKey: shown?.imageKey ?? null,
    })
    .onConflictDoNothing({ target: [item.ownerId, item.source, item.externalId] })
    .returning({ id: item.id });
  if (!created) return undefined;

  await linkEntries(tx, ownerId, created.id, page);
  if (page.releases.length > 0) {
    await tx.insert(item_release).values(releaseRows(created.id, page).map(({ row }) => row));
  }
  return created.id;
}

type Added =
  | { readonly created: false; readonly itemId: string }
  | { readonly created: true; readonly itemId: string; readonly picture: PictureOutcome };

/**
 * Adds the page's Item to the viewer's Item Database, or answers the one they already have for
 * that MFC id. A full Item Database adds nothing, and a picture over the quota is left out.
 */
export async function addMfcItemIfMissing(
  tx: Tx,
  viewer: Viewer,
  page: MfcItemPage,
  picture: SavedPicture | null,
): Promise<Result<Added, MfcItemNotPersisted | ItemDatabaseFull>> {
  await lockItemDatabase(tx, viewer);
  const existingId = await findMfcItem(tx, viewer, page.mfcItemId);
  if (existingId) return Result.ok({ itemId: existingId, created: false });
  if (await itemDatabaseIsFull(tx, viewer)) return Result.err(new ItemDatabaseFull());
  const { shown, outcome } = pictureToShow(picture);
  const createdId = await createMfcItemIfAbsent(tx, viewer.userId, page, shown);
  if (!createdId) return Result.err(new MfcItemNotPersisted({ mfcItemId: page.mfcItemId }));
  return Result.ok({ itemId: createdId, created: true, picture: outcome });
}

async function lockItem(tx: Tx, ownerId: string, itemId: string) {
  const [locked] = await tx
    .select({
      id: item.id,
      title: item.title,
      mfcTitle: item.mfcTitle,
      numbering: item.numbering,
      category: item.category,
      version: item.version,
      scale: item.scale,
      height: item.height,
      width: item.width,
      depth: item.depth,
      mfcMetadataVersion: item.mfcMetadataVersion,
      contentLabel: item.contentLabel,
      mfcRatingId: item.mfcRatingId,
      legacyImageUrl: item.legacyImageUrl,
      imageKey: item.imageKey,
    })
    .from(item)
    .where(and(eq(item.ownerId, ownerId), eq(item.id, itemId)))
    .for("update");
  return locked;
}

type LockedItem = NonNullable<Awaited<ReturnType<typeof lockItem>>>;

function storedLinks(tx: Tx, itemId: string) {
  return tx
    .select({
      externalId: entry.externalId,
      category: entry.category,
      name: entry.name,
      sourceLabel: entry_to_item.sourceLabel,
      roles: entry_to_item.roles,
      materialPercentage: entry_to_item.materialPercentage,
    })
    .from(entry_to_item)
    .innerJoin(entry, eq(entry.id, entry_to_item.entryId))
    .where(eq(entry_to_item.itemId, itemId))
    .orderBy(asc(entry.externalId));
}

type Link = Awaited<ReturnType<typeof storedLinks>>[number];

function pageLink(link: MfcEntryLink): Link {
  return {
    externalId: link.externalId,
    category: link.category,
    name: link.name,
    sourceLabel: link.sourceLabel,
    roles: [...link.roles],
    materialPercentage: storedPercentage(link.materialPercentage),
  };
}

type Snapshot = {
  readonly fields: Omit<LockedItem, "id">;
  readonly links: readonly Link[];
  readonly releaseKeys: readonly string[];
};

type ReleaseRow = ReturnType<typeof releaseRows>[number];

async function storedReleases(tx: Tx, itemId: string) {
  const rows = await tx
    .select({
      id: item_release.id,
      date: { start: item_release.date, precision: item_release.datePrecision },
      type: item_release.type,
      price: item_release.price,
      priceCurrency: item_release.priceCurrency,
      barcode: item_release.barcode,
    })
    .from(item_release)
    .where(eq(item_release.itemId, itemId));
  return rows.map((row) => ({
    id: row.id,
    key: releaseKey(row),
    precision: row.date.precision,
    date: row.date.start,
    type: row.type,
    priceCurrency: row.priceCurrency,
    barcode: row.barcode,
  }));
}

type KeyedRelease = { readonly key: string; readonly precision: string };

const sortedKeys = (releases: readonly KeyedRelease[]) =>
  releases.map((release) => `${release.key} ${release.precision}`).toSorted();

/** A release the page still lists keeps its id and selections, and takes the precision it reads. */
async function rereadPrecisions(
  tx: Tx,
  existing: Awaited<ReturnType<typeof storedReleases>>,
  rows: readonly ReleaseRow[],
) {
  const read = new Map(rows.map(({ key, row }) => [key, row.datePrecision]));
  for (const release of existing) {
    const precision = read.get(release.key);
    if (precision === undefined || precision === release.precision) continue;
    await tx
      .update(item_release)
      .set({ datePrecision: precision, updatedAt: new Date() })
      .where(eq(item_release.id, release.id));
  }
}

export type SelectionCounts = { readonly moved: number; readonly cleared: number };

async function applyReleases(
  tx: Tx,
  itemId: string,
  plan: ReleasePlan,
  rows: readonly ReleaseRow[],
): Promise<SelectionCounts> {
  const added = new Set(plan.addedReleaseIds);
  const inserts = rows.flatMap(({ row }) => (added.has(row.id) ? [row] : []));
  if (inserts.length > 0) await tx.insert(item_release).values(inserts);

  if (plan.moves.length > 0 || plan.staleReleaseIds.length > 0) {
    await lockCollectionItemsAfterTheirOrders(tx, eq(collection.itemId, itemId));
  }
  const moved: string[] = [];
  for (const { from, to } of plan.moves) {
    const remapped = await tx
      .update(collection)
      .set({ releaseId: to, updatedAt: new Date() })
      .where(and(eq(collection.itemId, itemId), eq(collection.releaseId, from)))
      .returning({ id: collection.id });
    moved.push(...remapped.map(({ id }) => id));
  }

  const movedFrom = new Set(plan.moves.map(({ from }) => from));
  const unmatched = plan.staleReleaseIds.filter((id) => !movedFrom.has(id));
  const cleared =
    unmatched.length === 0
      ? []
      : await tx
          .update(collection)
          .set({ releaseId: null, updatedAt: new Date() })
          .where(
            and(
              eq(collection.itemId, itemId),
              isNotNull(collection.releaseId),
              inArray(collection.releaseId, unmatched),
            ),
          )
          .returning({ id: collection.id });

  if (plan.staleReleaseIds.length > 0) {
    await tx
      .delete(item_release)
      .where(
        and(eq(item_release.itemId, itemId), inArray(item_release.id, [...plan.staleReleaseIds])),
      );
  }
  await advanceOrderReleaseDatesForCollectionItems(tx, moved);
  return { moved: moved.length, cleared: cleared.length };
}

type Refreshed = {
  readonly saved: "refreshed" | "unchanged";
  readonly selections: SelectionCounts;
  readonly picture: PictureOutcome;
};

/** Replaces one of the viewer's Items' details. A picture over the quota keeps the current one. */
export async function refreshItem(
  tx: Tx,
  viewer: Viewer,
  itemId: string,
  page: MfcItemPage,
  picture: SavedPicture | null,
): Promise<Result<Refreshed, ItemNotFound>> {
  const locked = await lockItem(tx, viewer.userId, itemId);
  if (!locked) return Result.err(new ItemNotFound());
  const { id, ...fields } = locked;
  const { shown, outcome } = pictureToShow(picture);
  const { legacyImageUrl, imageKey } = shown ?? fields;
  const existing = await storedReleases(tx, id);
  const rows = releaseRows(id, page);
  const keyed = rows.map(({ row, key }) => ({
    id: row.id,
    key,
    precision: row.datePrecision,
    date: row.date,
    type: row.type,
    priceCurrency: row.priceCurrency,
    barcode: row.barcode,
  }));
  const current: Snapshot = {
    fields,
    links: await storedLinks(tx, id),
    releaseKeys: sortedKeys(existing),
  };
  const next: Snapshot = {
    fields: { ...itemFields(page), legacyImageUrl, imageKey },
    links: linksInLockOrder(page).map(pageLink),
    releaseKeys: sortedKeys(keyed),
  };
  if (Bun.deepEquals(current, next)) {
    return Result.ok({
      saved: "unchanged",
      selections: { moved: 0, cleared: 0 },
      picture: outcome,
    });
  }

  await tx
    .update(item)
    .set({ ...itemFields(page), legacyImageUrl, imageKey, updatedAt: new Date() })
    .where(eq(item.id, id));
  await tx.delete(entry_to_item).where(eq(entry_to_item.itemId, id));
  await linkEntries(tx, viewer.userId, id, page);
  await rereadPrecisions(tx, existing, rows);
  const plan = buildReleasePlan({ existing, page: keyed });
  const selections = await applyReleases(tx, id, plan, rows);
  return Result.ok({ saved: "refreshed", selections, picture: outcome });
}
