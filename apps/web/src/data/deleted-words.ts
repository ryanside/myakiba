import type { Deleted, Restored } from "@myakiba/contracts/trash/schema";

type Noun = { readonly one: string; readonly many: string };

const ITEMS: Noun = { one: "item", many: "items" };

const counted = (count: number, { one, many }: Noun) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Names one record, or counts what came back of several, which can be fewer than were deleted. */
const whatCameBack =
  (title: string | null, noun: Noun, countOf: (restored: Restored) => number) =>
  (restored: Restored, isAll: boolean) => {
    if (title !== null) return title;
    const count = counted(countOf(restored), noun);
    return isAll ? count : `${count} came back.`;
  };

/** What the toast says for a delete that puts every record in Trash. */
export const movedToTrash =
  (noun: Noun) =>
  ({ count, title }: Deleted) => {
    return {
      title: "Moved to Trash",
      description: title ?? counted(count, noun),
      undone: {
        title: "Restored",
        describe: whatCameBack(title, noun, ({ restored }) => restored),
      },
    };
  };

/** Owned Order Items only leave their Order, so the toast never says they went to Trash. */
export function orderItemsRemoved(deleted: Deleted) {
  const { count, trashed, title } = deleted;
  if (trashed === count) return movedToTrash(ITEMS)(deleted);
  return {
    title: "Removed from order",
    description:
      trashed === 0
        ? (title ?? counted(count, ITEMS))
        : `${trashed.toLocaleString()} in Trash, ${(count - trashed).toLocaleString()} still in Collection`,
    undone: {
      title: "Back in order",
      describe: whatCameBack(
        title,
        ITEMS,
        ({ restored, skipped }) => restored - skipped.itemsInAnotherOrder,
      ),
    },
  };
}

export const listMembersRemoved = ({ count, title }: Deleted) => ({
  title: count === 1 ? "Removed from List" : `${count.toLocaleString()} removed from List`,
  description: title ?? "",
  undone: { title: "Back in List", describe: () => title ?? "" },
});
