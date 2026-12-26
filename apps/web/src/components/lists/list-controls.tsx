import type { InferOk } from "better-result";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ListInput } from "@myakiba/contracts/lists/schema";
import { useState } from "react";
import type { ReactNode } from "react";
import type { getLists } from "@/queries/lists";
import { ListFormDialog } from "@/components/lists/list-form-dialog";
import type { GridListViewMode } from "@/components/ui/view-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemControl, ItemControls, ItemControlsSelection } from "@/components/ui/item-controls";
import type { Saving } from "@/data/client";

type ListsPage = NonNullable<InferOk<Awaited<ReturnType<typeof getLists>>>>;
export type ListRecord = ListsPage["items"][number];

export function ListControls({
  list,
  viewMode,
  selected,
  active,
  isDeleting,
  onToggleSelection,
  onUpdate,
  onDelete,
  children,
}: {
  readonly list: ListRecord;
  readonly viewMode: GridListViewMode;
  readonly selected: boolean;
  readonly active: boolean;
  readonly isDeleting: boolean;
  readonly onToggleSelection: () => void;
  readonly onUpdate: (listId: string, input: ListInput) => Saving;
  readonly onDelete: (listId: string) => Saving;
  readonly children: ReactNode;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  return (
    <ItemControls
      variant={viewMode === "grid" ? "card" : "row"}
      active={selected || active || menuOpen}
      className={
        viewMode === "grid"
          ? "pointer-coarse:static pointer-coarse:mt-2 pointer-coarse:ml-auto pointer-coarse:w-fit"
          : undefined
      }
    >
      <ItemControlsSelection
        checked={selected}
        onCheckedChange={onToggleSelection}
        label={`${selected ? "Deselect" : "Select"} ${list.title}`}
      />
      {children}
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          render={
            <ItemControl aria-label={`Actions for ${list.title}`} title="More actions">
              <HugeiconsIcon icon={MoreHorizontalIcon} />
            </ItemControl>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                setMenuOpen(false);
                setEditOpen(true);
              }}
            >
              <HugeiconsIcon icon={Edit03Icon} />
              Edit
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              disabled={isDeleting}
              onClick={() => {
                setMenuOpen(false);
                return onDelete(list.id);
              }}
            >
              <HugeiconsIcon icon={Delete02Icon} />
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ListFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit List"
        description="Change this List's title or description."
        initialTitle={list.title}
        initialDescription={list.description}
        submitLabel="Save"
        onSubmit={(input) => onUpdate(list.id, input)}
      />
    </ItemControls>
  );
}
