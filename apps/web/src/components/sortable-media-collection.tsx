import { DndContext, DragOverlay } from "@dnd-kit/core";
import { restrictToWindowEdges, snapCenterToCursor } from "@dnd-kit/modifiers";
import {
  SortableContext,
  rectSortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import DragDropVerticalIcon from "@hugeicons/core-free-icons/DragDropVerticalIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ComponentProps, ReactNode } from "react";
import { ItemControl } from "@/components/ui/item-controls";
import type { SortableItems } from "@/hooks/use-sortable-items";
import { cn } from "@/lib/utils";

export function SortableMediaCollection({
  sortable,
  vertical,
  children,
}: {
  readonly sortable: SortableItems;
  readonly vertical: boolean;
  readonly children: ReactNode;
}): React.JSX.Element {
  return (
    <DndContext key={sortable.dndEpoch} {...sortable.dndContextProps}>
      <SortableContext
        items={sortable.itemIds}
        strategy={vertical ? verticalListSortingStrategy : rectSortingStrategy}
      >
        {children}
      </SortableContext>
      <DragLabel label={sortable.overlayLabel} />
    </DndContext>
  );
}

const GAP_FROM_WINDOW_EDGE = "p-2";
const LABEL_PLACE = [snapCenterToCursor, restrictToWindowEdges];

export function DragLabel({ label }: { readonly label: string | null }): React.JSX.Element {
  return (
    <DragOverlay
      className="pointer-events-none flex items-center justify-center"
      dropAnimation={null}
      modifiers={LABEL_PLACE}
      zIndex={50}
    >
      {label === null ? null : (
        <div className={cn("shrink-0", GAP_FROM_WINDOW_EDGE)}>
          <div
            aria-hidden="true"
            className="w-max max-w-64 truncate rounded-lg bg-popover px-2.5 py-1.5 text-sm font-medium text-popover-foreground shadow-md ring-1 ring-foreground/10"
          >
            {label}
          </div>
        </div>
      )}
    </DragOverlay>
  );
}

export function DragHandle({
  label,
  ...props
}: ComponentProps<typeof ItemControl> & { readonly label: string }): React.JSX.Element {
  return (
    <ItemControl
      type="button"
      className="touch-none cursor-grab active:cursor-grabbing"
      {...props}
      aria-label={label}
      title="Drag to reorder"
    >
      <HugeiconsIcon icon={DragDropVerticalIcon} aria-hidden="true" />
    </ItemControl>
  );
}
