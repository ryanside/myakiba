import { and, eq, ne, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { order } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

const UNDATED = sql`10000000`;
const daysTo = (day: AnyPgColumn) => sql`(${day} - DATE '2000-01-01')`;

/**
 * Where a card stands by its column's own date: a number of days, whose fraction orders the cards
 * of one day by age and then by id, so no two cards share a place and a card fits between any two.
 * Each status counts from its own base, so a card never has the same date place in two columns.
 */
const datePlace = sql`(
  CASE ${order.status}
    WHEN 'Ordered' THEN COALESCE(${daysTo(order.releaseDate)}, ${UNDATED})
    WHEN 'Shipped' THEN 100000000 + COALESCE(-${daysTo(order.shippingDate)}, ${UNDATED})
    ELSE 200000000 + COALESCE(-${daysTo(order.collectionDate)}, ${UNDATED})
  END
  + EXTRACT(EPOCH FROM ${order.createdAt}) * 1e-10
  + hashtext(${order.id}) * 1e-26
)`;

/** A card dropped by hand keeps its place until its status or its column's date changes. */
const cardPlace = sql<string>`CASE
  WHEN ${order.boardPlace} IS NOT NULL AND ${order.boardDatePlace} = ${datePlace} THEN ${order.boardPlace}
  ELSE ${datePlace}
END`;

export const boardOrder = sql`${cardPlace}, ${order.id}`;

/** The gap of a column a card is dropped in, or null when the card beside it is not in that column. */
export async function findBoardGap(
  tx: Tx,
  userId: string,
  {
    orderId,
    status,
    anchorId,
    placement,
  }: Omit<BoardMove, "status"> & { readonly orderId: string; readonly status: OrderStatus },
) {
  const column = await tx
    .select({ id: order.id, place: cardPlace })
    .from(order)
    .where(and(eq(order.userId, userId), eq(order.status, status), ne(order.id, orderId)))
    .orderBy(boardOrder);
  const anchor = column.findIndex(({ id }) => id === anchorId);
  if (anchor === -1) return null;
  const below = placement === "before" ? anchor : anchor + 1;
  return { above: column[below - 1]?.place, below: column[below]?.place };
}

type BoardGap = NonNullable<Awaited<ReturnType<typeof findBoardGap>>>;

function middleOf({ above, below }: BoardGap) {
  if (above === undefined) return sql`${below}::numeric - 1`;
  if (below === undefined) return sql`${above}::numeric + 1`;
  return sql`(${above}::numeric + ${below}::numeric) * 0.5`;
}

/** Places a card in a gap. In the gap its own date gives it, it has no place and follows its date. */
export async function placeOnBoard(tx: Tx, orderId: string, gap: BoardGap): Promise<void> {
  const dateFits = sql`${datePlace} > ${gap.above ?? "-Infinity"}::numeric AND ${datePlace} < ${gap.below ?? "Infinity"}::numeric`;
  await tx
    .update(order)
    .set({
      boardPlace: sql`CASE WHEN ${dateFits} THEN NULL ELSE ${middleOf(gap)} END`,
      boardDatePlace: sql`CASE WHEN ${dateFits} THEN NULL ELSE ${datePlace} END`,
    })
    .where(eq(order.id, orderId));
}
