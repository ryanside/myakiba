import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Result } from "better-result";
import { SHOWN_TRASH_KINDS } from "@myakiba/contracts/trash/schema";
import type { PurgeBody, RestoreBody } from "@myakiba/contracts/trash/schema";
import { trash } from "@myakiba/db/schema/figure";
import { command, paginateBy, query } from "@/domain/kernel";
import { NotInTrash } from "@/lib/errors/not-in-trash";
import { inChunks } from "@/lib/in-chunks";
import { restoreRows } from "@/lib/trash/restore";
import { stillInTrash } from "@/lib/trash/trash";

const shownTo = (userId: string) =>
  and(eq(trash.userId, userId), inArray(trash.kind, SHOWN_TRASH_KINDS), stillInTrash);

/** `shownTo` lets no other kind through. */
const shownKind = sql<(typeof SHOWN_TRASH_KINDS)[number]>`${trash.kind}`;

/** An Order's items include the Owned ones it only let go. */
const itemCount = sql<number | null>`CASE ${trash.kind}
  WHEN 'order' THEN jsonb_array_length(${trash.snapshot}->'items') + jsonb_array_length(${trash.snapshot}->'detached')
  WHEN 'list' THEN jsonb_array_length(${trash.snapshot}->'members')
END`;

export const Trash = {
  list: query(
    { action: "trash.list", failure: "Failed to load Trash" },
    async (scope, input: { readonly limit: number; readonly offset: number }) => {
      const select = {
        id: trash.id,
        kind: shownKind,
        title: trash.title,
        itemCount,
        deletedAt: trash.deletedAt,
      };
      const page = await paginateBy(scope, input, {
        select,
        rows: (fields: typeof select) =>
          scope.tx.select(fields).from(trash).where(shownTo(scope.viewer.userId)).$dynamic(),
        orderBy: [
          [trash.deletedAt, "desc"],
          [trash.id, "desc"],
        ],
      });
      scope.log.set({ trash: { resultCount: page.items.length } });
      return Result.ok({
        ...page,
        items: page.items.map((row) => ({ ...row, deletedAt: row.deletedAt.toISOString() })),
        limit: input.limit,
        offset: input.offset,
      });
    },
  ),

  restore: command(
    { action: "trash.restore", failure: "Failed to restore" },
    async (scope, input: RestoreBody) => {
      const restored = await restoreRows(scope.tx, scope.viewer.userId, input);
      if (restored.isErr()) return restored;
      const { left, ...counts } = restored.value;
      scope.log.set({ trash: { ...counts, left: left.length } });
      return Result.ok(restored.value);
    },
  ),

  /** Deletes forever. It locks the rows in id order, as a restore of them does. */
  purge: command(
    { action: "trash.purge", failure: "Failed to delete from Trash" },
    async (scope, input: PurgeBody) => {
      const rows = await scope.tx
        .select({ id: trash.id })
        .from(trash)
        .where(
          and(
            shownTo(scope.viewer.userId),
            "ids" in input ? inArray(trash.id, input.ids) : undefined,
          ),
        )
        .orderBy(asc(trash.id))
        .for("update");
      if ("ids" in input && rows.length === 0) return Result.err(new NotInTrash());
      await inChunks(rows, (chunk) =>
        scope.tx.delete(trash).where(
          inArray(
            trash.id,
            chunk.map(({ id }) => id),
          ),
        ),
      );
      scope.log.set({ trash: { purged: rows.length } });
      return Result.ok({ count: rows.length });
    },
  ),
};
