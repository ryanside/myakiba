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
  selectedCount,
  selection,
  action,
  isBusy,
  onClearSelection,
  onDelete,
}: {
  readonly selectedCount: number;
  readonly selection: string;
  readonly action: string;
  readonly isBusy: boolean;
  readonly onClearSelection: () => void;
  readonly onDelete: () => Saving;
}): React.JSX.Element {
  return (
    <ActionBar
      open={selectedCount > 0}
      onOpenChange={(open) => {
        if (!open) onClearSelection();
      }}
    >
      <ActionBarSelection className="border-none">{selection}</ActionBarSelection>
      <ActionBarSeparator />
      <ActionBarGroup>
        <ActionBarItem
          disabled={selectedCount === 0 || isBusy}
          onClick={onDelete}
          variant="destructive"
        >
          <HugeiconsIcon icon={Delete02Icon} />
          <span>{action}</span>
        </ActionBarItem>
      </ActionBarGroup>
      <ActionBarSeparator />
      <ActionBarClose aria-label="Clear selection">
        <HugeiconsIcon icon={Cancel01Icon} />
      </ActionBarClose>
    </ActionBar>
  );
}
