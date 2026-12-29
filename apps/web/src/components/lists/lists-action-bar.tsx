import { XIcon } from "@/components/icons/x-icon";
import { TrashIcon } from "@/components/icons/trash-icon";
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
          <TrashIcon />
          <span>{action}</span>
        </ActionBarItem>
      </ActionBarGroup>
      <ActionBarSeparator />
      <ActionBarClose aria-label="Clear selection">
        <XIcon />
      </ActionBarClose>
    </ActionBar>
  );
}
