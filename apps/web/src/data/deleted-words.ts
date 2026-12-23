import type { Deleted } from "@myakiba/contracts/trash/schema";

type Noun = { readonly one: string; readonly many: string };

const ITEMS: Noun = { one: "item", many: "items" };

const counted = (count: number, { one, many }: Noun) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** What the toast says for a delete that puts every record in Trash. */
export const movedToTrash =
  (noun: Noun) =>
  ({ count, title }: Deleted) => ({
    title: "Moved to Trash",
    description: title ?? counted(count, noun),
    undone: "Restored",
  });

/** Owned Order Items only leave their Order, so the toast never says they went to Trash. */
export function orderItemsRemoved(deleted: Deleted) {
  const { count, trashed, title } = deleted;
  if (trashed === count) return movedToTrash(ITEMS)(deleted);
  return {
    title: "Removed from order",
    description:
      trashed === 0
        ? (title ?? counted(count, ITEMS))
        : `${counted(trashed, ITEMS)} moved to Trash, ${count - trashed} still in your Collection`,
    undone: "Back in order",
  };
}

export const listMembersRemoved = ({ count, title }: Deleted) => ({
  title: count === 1 ? "Removed from List" : `${count.toLocaleString()} removed from List`,
  description: title ?? "",
  undone: "Back in List",
});
