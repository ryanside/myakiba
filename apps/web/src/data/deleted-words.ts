import type { Deleted, Restored } from "@myakiba/contracts/trash/schema";
import { formatCount } from "@/lib/list-text";

type Noun = { readonly one: string; readonly many: string };

const ITEMS: Noun = { one: "item", many: "items" };

const whatCameBack =
  (title: string | null, noun: Noun, countOf: (restored: Restored) => number) =>
  (restored: Restored, isAll: boolean) => {
    if (title !== null) return title;
    const count = formatCount(countOf(restored), noun.one, noun.many);
    return isAll ? count : `${count} came back.`;
  };

export const movedToTrash =
  (noun: Noun) =>
  ({ count, title }: Deleted) => {
    return {
      title: "Moved to Trash",
      description: title ?? formatCount(count, noun.one, noun.many),
      undone: {
        title: "Restored",
        describe: whatCameBack(title, noun, ({ restored }) => restored),
        isInTrash: true as const,
      },
    };
  };

export function orderItemsRemoved(deleted: Deleted) {
  const { count, trashed, title } = deleted;
  if (trashed === count) return movedToTrash(ITEMS)(deleted);
  return {
    title: "Removed from order",
    description:
      trashed === 0
        ? (title ?? formatCount(count, ITEMS.one, ITEMS.many))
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
