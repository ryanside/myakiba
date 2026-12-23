import type { Deleted } from "@myakiba/contracts/trash/schema";

type Noun = { readonly one: string; readonly many: string };

const ITEMS: Noun = { one: "item", many: "items" };

const counted = (count: number, { one, many }: Noun) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** What the toast says for a delete that puts every record in Trash. */
export const movedToTrash =
  (noun: Noun) =>
  ({ count, title }: Deleted) => {
    const description = title ?? counted(count, noun);
    return { title: "Moved to Trash", description, undone: { title: "Restored", description } };
  };

/** Owned Order Items only leave their Order, so the toast never says they went to Trash. */
export function orderItemsRemoved(deleted: Deleted) {
  const { count, trashed, title } = deleted;
  if (trashed === count) return movedToTrash(ITEMS)(deleted);
  const items = title ?? counted(count, ITEMS);
  return {
    title: "Removed from order",
    description:
      trashed === 0
        ? items
        : `${trashed.toLocaleString()} in Trash, ${(count - trashed).toLocaleString()} still in Collection`,
    undone: { title: "Back in order", description: items },
  };
}

export const listMembersRemoved = ({ count, title }: Deleted) => ({
  title: count === 1 ? "Removed from List" : `${count.toLocaleString()} removed from List`,
  description: title ?? "",
  undone: { title: "Back in List", description: title ?? "" },
});
