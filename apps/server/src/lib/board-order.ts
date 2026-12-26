import { and, eq, ne, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { order } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

const UNDATED_DAYS = sql`10000000`;
const SHIPPED_START = sql`100000000`;
const OWNED_START = sql`200000000`;
const DAYS_PER_SECOND_OF_AGE = sql`1e-10`;
const DAYS_PER_HASH_OF_ID = sql`1e-26`;
const daysTo = (day: AnyPgColumn) => sql`(${day} - DATE '2000-01-01')`;

const datePlace = sql`(
  CASE ${order.status}
    WHEN 'Ordered' THEN COALESCE(${daysTo(order.releaseDate)}, ${UNDATED_DAYS})
    WHEN 'Shipped' THEN ${SHIPPED_START} + COALESCE(-${daysTo(order.shippingDate)}, ${UNDATED_DAYS})
    ELSE ${OWNED_START} + COALESCE(-${daysTo(order.collectionDate)}, ${UNDATED_DAYS})
  END
  + EXTRACT(EPOCH FROM ${order.createdAt}) * ${DAYS_PER_SECOND_OF_AGE}
  + hashtext(${order.id}) * ${DAYS_PER_HASH_OF_ID}
)`;

const isWhereDropped = sql`${order.boardPlace} IS NOT NULL AND ${order.boardDatePlace} = ${datePlace}`;
const cardPlace = sql<string>`CASE WHEN ${isWhereDropped} THEN ${order.boardPlace} ELSE ${datePlace} END`;

/**
 * The Dashboard board's one order. Each column runs by its own date, with undated cards last. A
 * dropped card keeps its `board_place` only while its date place is the one saved beside it, so a
 * write that changes the Order's status or date puts the card back by date and clears nothing.
 */
export const boardOrder = sql`${cardPlace}, ${order.id}`;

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

/** Differs by card, so two cards dropped in one gap at once never share a place. */
const shareOfGap = sql`(0.5 + hashtext(${order.id}) * 1e-10)`;

function placeIn({ above, below }: BoardGap) {
  if (above === undefined) return sql`${below}::numeric - ${shareOfGap}`;
  if (below === undefined) return sql`${above}::numeric + ${shareOfGap}`;
  return sql`${above}::numeric + (${below}::numeric - ${above}::numeric) * ${shareOfGap}`;
}

export async function placeOnBoard(tx: Tx, orderId: string, gap: BoardGap): Promise<void> {
  const isItsDatePlace = sql`${datePlace} > ${gap.above ?? "-Infinity"}::numeric AND ${datePlace} < ${gap.below ?? "Infinity"}::numeric`;
  await tx
    .update(order)
    .set({
      boardPlace: sql`CASE WHEN ${isItsDatePlace} THEN NULL ELSE ${placeIn(gap)} END`,
      boardDatePlace: sql`CASE WHEN ${isItsDatePlace} THEN NULL ELSE ${datePlace} END`,
    })
    .where(eq(order.id, orderId));
}
