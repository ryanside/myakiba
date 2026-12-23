import type { CollectionItem, OrderedCollection } from "@myakiba/contracts/collection/types";
import { ORDERED_HEAD_ROWS } from "@myakiba/contracts/shared/ordered-list";
import { answerRows } from "./orders-list";

/** Answers the id read and the rows read of the Collection page from `items`. */
export function answerCollection(url: URL, items: readonly CollectionItem[]): Response {
  if (url.pathname === "/api/collection/rows") return answerRows(url, items, ({ id }) => id);
  const search = url.searchParams.get("search") ?? "";
  const matches = items.filter(({ itemTitle }) => itemTitle.includes(search));
  return Response.json({
    ids: matches.map(({ id }) => id),
    head: matches.slice(0, ORDERED_HEAD_ROWS),
    totalCount: matches.length,
    totalValue: matches.reduce((sum, { price }) => sum + price, 0),
    paidItemCount: matches.length,
    totalItemsThisMonth: 0,
  } satisfies OrderedCollection);
}
