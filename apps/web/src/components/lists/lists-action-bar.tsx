import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import type { Saving } from "@/data/client";

export function ListsActionBar({
  selectedListIds,
  isDeleting,
  onClearSelection,
  onDeleteLists,
}: {
  readonly selectedListIds: ReadonlySet<string>;
  readonly isDeleting: boolean;
  readonly onClearSelection: () => void;
  readonly onDeleteLists: (listIds: ReadonlySet<string>) => Saving;
}): React.JSX.Element {
  const selectedCount = selectedListIds.size;
  const deleteSelected = async () => {
    const deleted = await onDeleteLists(selectedListIds);
    if (deleted.isOk()) onClearSelection();
  };

  return (
    <ActionBar
      open={selectedCount > 0}
      onOpenChange={(open) => {
        if (!open) onClearSelection();
      }}
    >
      <ActionBarSelection className="border-none">
        {selectedCount} {selectedCount === 1 ? "List" : "Lists"} selected
      </ActionBarSelection>
      <ActionBarSeparator />
      <ActionBarGroup>
        <ActionBarItem
          disabled={selectedCount === 0 || isDeleting}
          onSelect={(event) => {
            event.preventDefault();
            return deleteSelected();
          }}
          variant="destructive"
        >
          <HugeiconsIcon icon={Delete02Icon} />
          <span>{isDeleting ? "Deleting..." : "Delete"}</span>
        </ActionBarItem>
      </ActionBarGroup>
      <ActionBarSeparator />
      <ActionBarClose aria-label="Clear selection">
        <HugeiconsIcon icon={Cancel01Icon} />
      </ActionBarClose>
    </ActionBar>
  );
}
