import type { InferOk } from "better-result";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import LibraryIcon from "@hugeicons/core-free-icons/LibraryIcon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { TRASH_DAYS } from "@myakiba/contracts/trash/schema";
import { formatCount } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import type { getTrash } from "@/queries/trash";

type TrashPage = InferOk<Awaited<ReturnType<typeof getTrash>>>;
export type TrashRow = TrashPage["items"][number];

const DAY_MS = 86_400_000;

const KINDS = {
  order: { icon: PackageIcon, label: "Order" },
  collectionItem: { icon: LibraryIcon, label: "Collection item" },
  list: { icon: Folder01Icon, label: "List" },
};

function daysLeft(deletedAt: string): number {
  const left = Math.ceil((Date.parse(deletedAt) - Date.now()) / DAY_MS + TRASH_DAYS);
  return Math.min(TRASH_DAYS, Math.max(1, left));
}

export function TrashListRow({
  row,
  onRestore,
  onDeleteForever,
}: {
  readonly row: TrashRow;
  readonly onRestore: () => void;
  readonly onDeleteForever: () => void;
}): React.JSX.Element {
  const { icon, label } = KINDS[row.kind];
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
      <HugeiconsIcon
        icon={icon}
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={row.title}>
          {row.title}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {[
            label,
            row.kind === "order" && row.itemCount
              ? formatCount(row.itemCount, "item", "items")
              : null,
            `${formatCount(daysLeft(row.deletedAt), "day", "days")} left`,
          ]
            .filter((part) => part !== null)
            .join(" · ")}
        </p>
      </div>
      <Button
        data-restore=""
        variant="outline"
        size="sm"
        aria-label={`Restore ${row.title}`}
        onClick={onRestore}
      >
        Restore
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Delete ${row.title} forever`}
        title="Delete forever"
        onClick={onDeleteForever}
      >
        <HugeiconsIcon icon={Delete02Icon} />
      </Button>
    </li>
  );
}
