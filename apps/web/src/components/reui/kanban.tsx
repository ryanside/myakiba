import * as React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  getFirstCollision,
  KeyboardSensor,
  MeasuringStrategy,
  pointerWithin,
  PointerSensor,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  CollisionDetection,
  DraggableAttributes,
  DraggableSyntheticListeners,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  DropAnimation,
  UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  defaultAnimateLayoutChanges,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { AnimateLayoutChanges } from "@dnd-kit/sortable";
import { CSS, getEventCoordinates } from "@dnd-kit/utilities";
import type { Coordinates } from "@dnd-kit/utilities";
import { createPortal } from "react-dom";

import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import { Z_INDEX } from "@/lib/z-index";

interface KanbanContextProps<T> {
  columns: Record<string, T[]>;
  getItemId: (item: T) => string;
  activeId: UniqueIdentifier | null;
}

// oxlint-disable-next-line typescript/no-explicit-any -- A React context cannot carry the board's item type parameter (until 2027-04-16, approved by root, pending operator review)
const KanbanContext = createContext<KanbanContextProps<any>>({
  columns: {},
  getItemId: () => "",
  activeId: null,
});

const ItemContext = createContext<{
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners | undefined;
  setActivatorNodeRef?: (element: HTMLElement | null) => void;
  isDragging?: boolean;
}>({
  attributes: {} as DraggableAttributes,
  listeners: undefined,
  isDragging: false,
});

const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

const dropAnimationConfig: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: "0.4",
      },
    },
  }),
};

function getDragY(event: DragMoveEvent): number | null {
  const start = getEventCoordinates(event.activatorEvent);
  if (start) return start.y + event.delta.y;
  const card = event.active.rect.current.translated;
  return card && card.top + card.height / 2;
}

class MousePenSensor extends PointerSensor {
  static override activators: (typeof PointerSensor)["activators"] = [
    {
      eventName: "onPointerDown",
      handler: (event, options) =>
        event.nativeEvent.pointerType !== "touch" &&
        PointerSensor.activators.some(({ handler }) => handler(event, options)),
    },
  ];
}

// dnd-kit gives every item a new drag context when a sensor's options are a new object.
const MOUSE_PEN_OPTIONS = { activationConstraint: { distance: 10 } };
const TOUCH_OPTIONS = { activationConstraint: { delay: 250, tolerance: 8 } };
const KEYBOARD_OPTIONS = { coordinateGetter: sortableKeyboardCoordinates };

const SIDE_PX = 72;
const FIRST_STEP_MS = 350;
const NEXT_STEP_MS = 1200;

function useColumnSteps() {
  const boardRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useMotionPreference().reduce;
  const pointer = useRef<Coordinates | null>(null);
  const side = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    side.current = 0;
  }, []);
  useEffect(() => stop, [stop]);

  const track = useCallback(() => {
    const board = boardRef.current;
    if (!board || !pointer.current || board.scrollWidth <= board.clientWidth) return;
    const { left, right } = board.getBoundingClientRect();
    const { x } = pointer.current;
    const next = Number(x > right - SIDE_PX) - Number(x < left + SIDE_PX);
    if (next === side.current) return;
    stop();
    side.current = next;
    if (next === 0) return;
    const step = () => {
      const column = board.querySelector('[data-slot="kanban-column"]');
      board.scrollBy({
        left: next * (column?.clientWidth ?? board.clientWidth),
        behavior: reducedMotion ? "instant" : "smooth",
      });
      timer.current = setTimeout(step, NEXT_STEP_MS);
    };
    timer.current = setTimeout(step, FIRST_STEP_MS);
  }, [reducedMotion, stop]);

  const inView = useCallback((at: Coordinates | null): Coordinates | null => {
    // A drag event's own `delta` counts the board's scroll until the card changes column.
    pointer.current = at;
    const board = boardRef.current;
    if (!at || !board || board.scrollWidth <= board.clientWidth) return at;
    const { left, right } = board.getBoundingClientRect();
    return { x: Math.min(Math.max(at.x, left + SIDE_PX), right - SIDE_PX), y: at.y };
  }, []);

  const autoScroll = useMemo(
    () => ({ canScroll: (element: Element) => element !== boardRef.current }),
    [],
  );

  return { boardRef, track, stop, inView, autoScroll };
}

export interface KanbanMoveEvent<T, TColumnId extends string = string> {
  event: DragEndEvent;
  activeContainer: TColumnId;
  activeIndex: number;
  overContainer: TColumnId;
  overIndex: number;
  columns: Record<TColumnId, T[]>;
}

export interface KanbanRootProps<T, TColumnId extends string = string> extends Omit<
  useRender.ComponentProps<"div">,
  "children"
> {
  value: Record<TColumnId, T[]>;
  onValueChange: (value: Record<TColumnId, T[]>) => void;
  getItemValue: (item: T) => string;
  children: ReactNode;
  onMove?: (event: KanbanMoveEvent<T, TColumnId>) => void;
  /**
   * Runs as a drag ends or is cancelled, after `onMove`. A parent that shows an arrangement of its
   * own during a drag gives it up here: dnd-kit looks up the card to focus in the same render.
   */
  onRelease?: () => void;
}

function Kanban<T, TColumnId extends string = string>({
  value,
  onValueChange,
  getItemValue,
  children,
  className,
  render,
  onMove,
  onRelease,
  ...props
}: KanbanRootProps<T, TColumnId>) {
  const columns = value;
  const setColumns = onValueChange;
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const originalContainerRef = useRef<TColumnId | null>(null);
  const originalIndexRef = useRef<number | null>(null);
  const { boardRef, track: trackSteps, stop: stopSteps, inView, autoScroll } = useColumnSteps();

  const sensors = useSensors(
    useSensor(MousePenSensor, MOUSE_PEN_OPTIONS),
    useSensor(TouchSensor, TOUCH_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_OPTIONS),
  );

  const columnIds = useMemo(() => Object.keys(columns) as TColumnId[], [columns]);

  const isColumn = useCallback(
    (id: UniqueIdentifier): id is TColumnId => columnIds.some((columnId) => columnId === id),
    [columnIds],
  );

  const findContainer = useCallback(
    (id: UniqueIdentifier) => {
      if (isColumn(id)) return id;
      return columnIds.find((key) => columns[key].some((item) => getItemValue(item) === id));
    },
    [columns, columnIds, getItemValue, isColumn],
  );

  const collisionDetectionStrategy = useCallback<CollisionDetection>(
    (dragged) => {
      const args = { ...dragged, pointerCoordinates: inView(dragged.pointerCoordinates) };

      // A pointer drag follows the pointer alone. The card's own rect moves with each column
      // change, so testing it against the columns can send the card back and forth forever.
      const intersections = args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
      const overId = getFirstCollision(intersections, "id");
      if (overId === null) return [{ id: args.active.id }];
      if (!isColumn(overId)) return [{ id: overId }];

      const itemIds = new Set(columns[overId].map(getItemValue));
      if (itemIds.size === 0) return [{ id: overId }];
      const closestItemId = getFirstCollision(
        closestCenter({
          ...args,
          droppableContainers: args.droppableContainers.filter((container) =>
            itemIds.has(String(container.id)),
          ),
        }),
        "id",
      );
      return [{ id: closestItemId ?? overId }];
    },
    [columns, getItemValue, inView, isColumn],
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      setActiveId(event.active.id);
      const container = findContainer(event.active.id) ?? null;
      originalContainerRef.current = container;
      originalIndexRef.current = container
        ? columns[container].findIndex((item) => getItemValue(item) === event.active.id)
        : null;
    },
    [columns, findContainer, getItemValue],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over) return;

      const activeContainer = findContainer(active.id);
      const overContainer = findContainer(over.id);

      if (!activeContainer || !overContainer) {
        return;
      }

      if (activeContainer !== overContainer) {
        const activeItems = columns[activeContainer];
        const overItems = columns[overContainer];

        const activeIndex = activeItems.findIndex((item: T) => getItemValue(item) === active.id);
        if (activeIndex === -1) return;

        let overIndex = overItems.findIndex((item: T) => getItemValue(item) === over.id);
        const dragY = getDragY(event);
        if (overIndex === -1) overIndex = overItems.length;
        else if (dragY !== null && dragY > over.rect.top + over.rect.height / 2) overIndex += 1;

        const newActiveItems = [...activeItems];
        const newOverItems = [...overItems];
        const [movedItem] = newActiveItems.splice(activeIndex, 1);
        if (movedItem === undefined) return;
        newOverItems.splice(overIndex, 0, movedItem);

        setColumns({
          ...columns,
          [activeContainer]: newActiveItems,
          [overContainer]: newOverItems,
        });
      }
    },
    [findContainer, getItemValue, setColumns, columns],
  );

  const handleDragCancel = useCallback(() => {
    setActiveId(null);
    stopSteps();
    originalContainerRef.current = null;
    originalIndexRef.current = null;
    onRelease?.();
  }, [onRelease, stopSteps]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const startContainer = originalContainerRef.current;
      const startIndex = originalIndexRef.current;
      const currentContainer = findContainer(active.id);
      let currentIndex =
        currentContainer === undefined
          ? -1
          : columns[currentContainer].findIndex((item: T) => getItemValue(item) === active.id);

      let nextColumns = columns;
      if (over && currentContainer) {
        const overContainer = findContainer(over.id);
        const overIndex = columns[currentContainer].findIndex(
          (item: T) => getItemValue(item) === over.id,
        );

        if (overContainer === currentContainer && overIndex !== -1 && currentIndex !== overIndex) {
          nextColumns = {
            ...columns,
            [currentContainer]: arrayMove(columns[currentContainer], currentIndex, overIndex),
          };
          setColumns(nextColumns);
          currentIndex = overIndex;
        }
      }

      setActiveId(null);
      stopSteps();
      originalContainerRef.current = null;
      originalIndexRef.current = null;

      if (over && startContainer && currentContainer) {
        onMove?.({
          event,
          activeContainer: startContainer,
          activeIndex: startIndex ?? currentIndex,
          overContainer: currentContainer,
          overIndex: currentIndex,
          columns: nextColumns,
        });
      }
    },
    [columns, findContainer, getItemValue, setColumns, onMove, stopSteps],
  );

  const contextValue = useMemo(
    () => ({ columns, getItemId: getItemValue, activeId }),
    [columns, getItemValue, activeId],
  );

  const defaultProps = {
    "data-slot": "kanban",
    ref: boardRef,
    "data-dragging": activeId !== null,
    className: cn(activeId !== null && "cursor-grabbing!", className),
    children,
  };

  return (
    <KanbanContext.Provider value={contextValue}>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        measuring={{
          droppable: {
            strategy: MeasuringStrategy.Always,
          },
        }}
        autoScroll={autoScroll}
        onDragStart={handleDragStart}
        onDragMove={trackSteps}
        onDragOver={handleDragOver}
        onDragEnd={(event) => {
          handleDragEnd(event);
          onRelease?.();
        }}
        onDragCancel={handleDragCancel}
      >
        {useRender({
          defaultTagName: "div",
          render,
          props: mergeProps<"div">(defaultProps, props),
        })}
      </DndContext>
    </KanbanContext.Provider>
  );
}

export type KanbanBoardProps = useRender.ComponentProps<"div">;

function KanbanBoard({ className, render, ...props }: KanbanBoardProps) {
  const defaultProps = {
    "data-slot": "kanban-board",
    className: cn("grid gap-4", className),
    children: props.children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

export interface KanbanColumnProps extends useRender.ComponentProps<"div"> {
  value: string;
}

function KanbanColumn({ value, className, render, ...props }: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({ id: value });

  const defaultProps = {
    "data-slot": "kanban-column",
    "data-value": value,
    ref: setNodeRef,
    className: cn("group/kanban-column flex flex-col", className),
    children: props.children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

export interface KanbanItemProps extends useRender.ComponentProps<"div"> {
  value: string;
}

function KanbanItem({ value, className, render, ...props }: KanbanItemProps) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    attributes,
    listeners,
    isDragging: isSortableDragging,
  } = useSortable({
    id: value,
    animateLayoutChanges,
  });

  const isItemDragging = useContext(KanbanContext).activeId !== null;
  const contextValue = useMemo(
    () => ({ attributes, listeners, setActivatorNodeRef, isDragging: isItemDragging }),
    [attributes, isItemDragging, listeners, setActivatorNodeRef],
  );

  const style = {
    transition,
    transform: CSS.Transform.toString(transform),
  } as CSSProperties;

  const defaultProps = {
    "data-slot": "kanban-item",
    "data-value": value,
    "data-dragging": isSortableDragging,
    ref: setNodeRef,
    style,
    className: cn(isSortableDragging && "opacity-50 z-50", className),
    children: props.children,
  };

  return (
    <ItemContext.Provider value={contextValue}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </ItemContext.Provider>
  );
}

function KanbanItemHandle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const { attributes, listeners, setActivatorNodeRef, isDragging } = useContext(ItemContext);

  const defaultProps = {
    "data-slot": "kanban-item-handle",
    "data-dragging": isDragging,
    ref: setActivatorNodeRef,
    ...attributes,
    ...listeners,
    // Letting go of a held card ends in a click, which would follow a link under the finger. The
    // capture phase runs before dnd-kit ends the drag.
    onTouchEndCapture: (event: React.TouchEvent) => {
      if (isDragging) event.preventDefault();
    },
    className: cn(isDragging ? "cursor-grabbing!" : "cursor-grab!", className),
    children: props.children,
  };

  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(defaultProps, props),
  });
}

export interface KanbanColumnContentProps extends useRender.ComponentProps<"div"> {
  value: string;
}

function KanbanColumnContent({ value, className, render, ...props }: KanbanColumnContentProps) {
  const { columns, getItemId } = useContext(KanbanContext);

  const itemIds = useMemo(() => columns[value]?.map(getItemId) ?? [], [columns, getItemId, value]);

  const defaultProps = {
    "data-slot": "kanban-column-content",
    className: cn("flex flex-col gap-2", className),
    children: props.children,
  };

  return (
    <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </SortableContext>
  );
}

export type KanbanOverlayProps = React.ComponentProps<typeof DragOverlay>;

function KanbanOverlay({ children, className, ...props }: KanbanOverlayProps) {
  const { activeId } = useContext(KanbanContext);
  const portalTarget = globalThis.document?.body;

  if (!portalTarget) return null;

  return createPortal(
    <DragOverlay
      dropAnimation={dropAnimationConfig}
      className={cn(activeId && "cursor-grabbing", className)}
      zIndex={Z_INDEX.dragOverlay}
      {...props}
    >
      {children}
    </DragOverlay>,
    portalTarget,
  );
}

export {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanItem,
  KanbanItemHandle,
  KanbanColumnContent,
  KanbanOverlay,
};
