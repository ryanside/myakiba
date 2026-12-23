import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Active, CollisionDetection } from "@dnd-kit/core";
import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { createContext, use, useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import { DragLabel } from "@/components/sortable-media-collection";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ItemControl } from "@/components/ui/item-controls";
import type { Saving } from "@/data/client";
import { centerKeyboardCoordinates, useDragOrder } from "@/hooks/use-drag-order";
import { MoveToBottomIcon, MoveToTopIcon } from "@/lib/icons";
import { capPassed } from "@/lib/list-text";

const PAGE_SCROLL = {
  canScroll: (element: Element) => element === document.scrollingElement,
};

// An expanded row is much taller than its neighbours, so the row that holds the pointer, or the
// label a key moved, wins over the one whose centre is nearest.
const rowUnderDrag: CollisionDetection = (args) => {
  const { left, top, width, height } = args.collisionRect;
  const pointerCoordinates = args.pointerCoordinates ?? {
    x: left + width / 2,
    y: top + height / 2,
  };
  const under = pointerWithin({ ...args, pointerCoordinates });
  return under.length > 0 ? under : closestCenter(args);
};

type Marks = {
  readonly draggedId: string | undefined;
  readonly drop: {
    readonly id: string;
    readonly placement: PositionOrderInput["placement"];
  } | null;
};
const MarksContext = createContext<Marks>({ draggedId: undefined, drop: null });

/** Moves rows of the list around it, or null while they cannot move. */
const MoveContext = createContext<((move: PositionOrderInput) => Saving) | null>(null);

/**
 * Lets the rows inside be dragged by their `RowDragHandle` into another order. Rows that mount
 * while the page scrolls under a drag take the drop too. It stays around a list whose rows cannot
 * be dragged, such as a filtered one, so a filter never mounts the list again.
 */
export function ArrangedRows({
  ids,
  canMove,
  selectedIds,
  selectionLabel,
  onMove,
  children,
}: {
  readonly ids: readonly string[];
  /** False while the list shows another order than the collector's own. */
  readonly canMove: boolean;
  readonly selectedIds: ReadonlySet<string>;
  /** What a dragged selection is called, such as "3 orders". */
  readonly selectionLabel: (count: number) => string;
  readonly onMove: (move: PositionOrderInput) => Saving;
  readonly children: ReactNode;
}): React.JSX.Element {
  // A finger rests on the handle before it drags, so a swipe that starts there still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: centerKeyboardCoordinates,
      scrollBehavior: "auto",
    }),
  );
  const labelOf = useCallback(
    ({ id, data }: Active) =>
      selectedIds.size > 1 && selectedIds.has(String(id))
        ? selectionLabel(selectedIds.size) + capPassed(selectedIds.size, WRITE_LIMITS.ids)
        : String(data.current?.["title"]),
    [selectedIds, selectionLabel],
  );
  // What is in hand names the most that can move, so a drop of more than that does nothing.
  const moveUpToCap = useCallback(
    async (move: PositionOrderInput) => {
      if (move.movedIds.length <= WRITE_LIMITS.ids) await onMove(move);
    },
    [onMove],
  );
  const { dndContextProps, activeId, dropIndicator, overlayLabel } = useDragOrder({
    ids,
    totalCount: ids.length,
    selectedIds,
    labelOf,
    instruction:
      "To reorder, press Space. Use the arrow keys to choose a new position, then press Space to drop it. Press Escape to cancel.",
    onMove: moveUpToCap,
  });
  const marks = useMemo(
    () => ({ draggedId: activeId, drop: dropIndicator }),
    [activeId, dropIndicator],
  );

  return (
    <DndContext
      {...dndContextProps}
      collisionDetection={rowUnderDrag}
      sensors={sensors}
      autoScroll={PAGE_SCROLL}
    >
      <MoveContext value={canMove && ids.length > 1 ? onMove : null}>
        <MarksContext value={marks}>{children}</MarksContext>
      </MoveContext>
      <DragLabel label={overlayLabel} />
    </DndContext>
  );
}

/** Rows inside an arranged row, such as an expanded Order's items, that cannot move there. */
export function FixedRows({ children }: { readonly children: ReactNode }): React.JSX.Element {
  return <MoveContext value={null}>{children}</MoveContext>;
}

/** Makes a row's element take a drop, and says where the drop would put the rows in hand. */
export function useDropRow(id: string) {
  const { setNodeRef } = useDroppable({ id });
  const { draggedId, drop } = use(MarksContext);
  return {
    setNodeRef,
    dropPlacement: drop?.id === id ? drop.placement : undefined,
    isDragged: draggedId === id,
  } as const;
}

type RowDragHandleProps = {
  readonly id: string;
  readonly title: string;
  readonly surface: "cell" | "tile";
};

/** A row's drag handle, for a table cell or for a tile's controls. None shows while rows cannot move. */
export function RowDragHandle(props: RowDragHandleProps): ReactNode {
  return use(MoveContext) && <DragHandle {...props} />;
}

function DragHandle({ id, title, surface }: RowDragHandleProps): React.JSX.Element {
  const { attributes, listeners, setNodeRef } = useDraggable({ id, data: { title } });
  const props = {
    ...attributes,
    ...listeners,
    ref: setNodeRef,
    type: "button" as const,
    title: "Drag to reorder",
    "aria-label": `Reorder ${title}`,
    className:
      "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing",
  };
  const icon = <HugeiconsIcon icon={DragDropVerticalIcon} aria-hidden="true" />;
  if (surface === "tile") return <ItemControl {...props}>{icon}</ItemControl>;
  return (
    <Button {...props} variant="ghost" size="icon-sm">
      {icon}
    </Button>
  );
}

/** The two moves a long list makes tedious to drag, set off from the menu items above them. */
export function MoveToEndItems({ id }: { readonly id: string }): ReactNode {
  const move = use(MoveContext);
  if (!move) return null;
  const moveToEnd = (placement: PositionOrderInput["placement"]) => () =>
    move({ movedIds: [id], anchorId: null, placement });
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={moveToEnd("before")}>
          <HugeiconsIcon icon={MoveToTopIcon} />
          Move to top
        </DropdownMenuItem>
        <DropdownMenuItem onClick={moveToEnd("after")}>
          <HugeiconsIcon icon={MoveToBottomIcon} />
          Move to bottom
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  );
}
