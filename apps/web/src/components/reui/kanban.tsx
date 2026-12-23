import * as React from "react";
import * as z from "zod";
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
  Modifiers,
  UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  defaultAnimateLayoutChanges,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { AnimateLayoutChanges } from "@dnd-kit/sortable";
import { CSS, getEventCoordinates } from "@dnd-kit/utilities";
import type { Coordinates } from "@dnd-kit/utilities";
import { createPortal } from "react-dom";

import { getCrossColumnInsertionIndex, getDragPositionY } from "@/components/reui/kanban-placement";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import { Z_INDEX } from "@/lib/z-index";

interface KanbanContextProps<T> {
  columns: Record<string, T[]>;
  getItemId: (item: T) => string;
  columnIds: string[];
  activeId: UniqueIdentifier | null;
  setActiveId: (id: UniqueIdentifier | null) => void;
  findContainer: (id: UniqueIdentifier) => string | undefined;
  isColumn: (id: UniqueIdentifier) => boolean;
  modifiers?: Modifiers;
}

// oxlint-disable-next-line typescript/no-explicit-any -- A React context cannot carry the board's item type parameter (until 2027-04-16, approved by root, pending operator review)
const KanbanContext = createContext<KanbanContextProps<any>>({
  columns: {},
  getItemId: () => "",
  columnIds: [],
  activeId: null,
  setActiveId: () => {},
  // oxlint-disable-next-line no-useless-undefined -- The explicit undefined says no column holds the id, which an empty body hides (until 2027-04-16, approved by root, pending operator review)
  findContainer: () => undefined,
  isColumn: () => false,
  modifiers: undefined,
});

const ColumnContext = createContext<{
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners | undefined;
  isDragging?: boolean;
  disabled?: boolean;
}>({
  attributes: {} as DraggableAttributes,
  listeners: undefined,
  isDragging: false,
  disabled: false,
});

const ItemContext = createContext<{
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners | undefined;
  setActivatorNodeRef?: (element: HTMLElement | null) => void;
  isDragging?: boolean;
  disabled?: boolean;
}>({
  attributes: {} as DraggableAttributes,
  listeners: undefined,
  isDragging: false,
  disabled: false,
});

const IsOverlayContext = createContext(false);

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
  const activationCoordinates = getEventCoordinates(event.activatorEvent);
  const activeRect = event.active.rect.current.translated;
  return getDragPositionY({
    activationY: activationCoordinates?.y ?? null,
    deltaY: event.delta.y,
    activeTop: activeRect?.top ?? null,
    activeHeight: activeRect?.height ?? 0,
  });
}

/** Leaves a finger to `TouchSensor`, so a swipe that starts on a card scrolls the page. */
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

/** How near a side of columns that scroll sideways a held card brings the next column in. */
const SIDE_PX = 72;
const FIRST_STEP_MS = 350;
/** Leaves about a second to react once a column has scrolled in. */
const NEXT_STEP_MS = 1500;

/**
 * Columns wider than their board scroll one at a time while a card is held at a side. dnd-kit's own
 * scroll runs past a column before the finger can follow it.
 */
function useColumnSteps() {
  const boardRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useMotionPreference().reduce;
  const startLeft = useRef(0);
  const side = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    side.current = 0;
  }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(() => {
    startLeft.current = boardRef.current?.scrollLeft ?? 0;
  }, []);

  const track = useCallback(
    ({ activatorEvent, delta }: DragMoveEvent) => {
      const board = boardRef.current;
      const from = getEventCoordinates(activatorEvent);
      if (!board || !from || board.scrollWidth <= board.clientWidth) return;
      const { left, right } = board.getBoundingClientRect();
      // `delta` counts the board's own scroll, which moves the columns and not the pointer.
      const x = from.x + delta.x - (board.scrollLeft - startLeft.current);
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
    },
    [reducedMotion, stop],
  );

  /** At a side the pointer is over a sliver of the next column, so the card goes by the column in view. */
  const inView = useCallback((pointer: Coordinates): Coordinates => {
    const board = boardRef.current;
    if (!board || board.scrollWidth <= board.clientWidth) return pointer;
    const { left, right } = board.getBoundingClientRect();
    return { x: Math.min(Math.max(pointer.x, left + SIDE_PX), right - SIDE_PX), y: pointer.y };
  }, []);

  const autoScroll = useMemo(
    () => ({ canScroll: (element: Element) => element !== boardRef.current }),
    [],
  );

  return { boardRef, start, track, stop, inView, autoScroll };
}

export interface KanbanMoveEvent<T, TColumnId extends string = string> {
  event: DragEndEvent;
  activeContainer: TColumnId;
  activeIndex: number;
  overContainer: TColumnId;
  overIndex: number;
  /** The columns as they are after the drop. */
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
  modifiers?: Modifiers;
}

function Kanban<T, TColumnId extends string = string>({
  value,
  onValueChange,
  getItemValue,
  children,
  className,
  render,
  onMove,
  modifiers,
  ...props
}: KanbanRootProps<T, TColumnId>) {
  const columns = value;
  const setColumns = onValueChange;
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const originalContainerRef = useRef<TColumnId | null>(null);
  const originalIndexRef = useRef<number | null>(null);
  const {
    boardRef,
    start: startSteps,
    track: trackSteps,
    stop: stopSteps,
    inView,
    autoScroll,
  } = useColumnSteps();

  const sensors = useSensors(
    useSensor(MousePenSensor, {
      activationConstraint: {
        distance: 10,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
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
      const { pointerCoordinates } = dragged;
      const args = {
        ...dragged,
        pointerCoordinates: pointerCoordinates && inView(pointerCoordinates),
      };
      if (isColumn(args.active.id)) {
        return closestCenter({
          ...args,
          droppableContainers: args.droppableContainers.filter((container) =>
            isColumn(container.id),
          ),
        });
      }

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
      startSteps();
      if (isColumn(event.active.id)) {
        originalContainerRef.current = null;
        originalIndexRef.current = null;
      } else {
        const container = findContainer(event.active.id) ?? null;
        originalContainerRef.current = container;
        originalIndexRef.current = container
          ? columns[container].findIndex((item) => getItemValue(item) === event.active.id)
          : null;
      }
    },
    [columns, findContainer, getItemValue, isColumn, startSteps],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over) return;

      if (isColumn(active.id)) return;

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

        const overIndex = getCrossColumnInsertionIndex({
          dragY: getDragY(event),
          overTop: over.rect.top,
          overHeight: over.rect.height,
          overIndex: overItems.findIndex((item: T) => getItemValue(item) === over.id),
          overItemCount: overItems.length,
          isOverColumn: isColumn(over.id),
        });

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
    [findContainer, getItemValue, isColumn, setColumns, columns],
  );

  const handleDragCancel = useCallback(() => {
    setActiveId(null);
    stopSteps();
    originalContainerRef.current = null;
    originalIndexRef.current = null;
  }, [stopSteps]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const startContainer = originalContainerRef.current;
      const startIndex = originalIndexRef.current;
      const currentContainer = isColumn(active.id) ? undefined : findContainer(active.id);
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

      if (!over) return;

      if (onMove && !isColumn(active.id)) {
        if (startContainer && currentContainer) {
          onMove({
            event,
            activeContainer: startContainer,
            activeIndex: startIndex ?? currentIndex,
            overContainer: currentContainer,
            overIndex: currentIndex,
            columns: nextColumns,
          });
        }
        return;
      }

      if (isColumn(active.id) && isColumn(over.id)) {
        const activeIndex = columnIds.indexOf(active.id);
        const overIndex = columnIds.indexOf(over.id);
        if (activeIndex !== overIndex) {
          const newOrder = arrayMove(columnIds, activeIndex, overIndex);
          const newColumns = Object.fromEntries(
            newOrder.map((key) => [key, columns[key]]),
          ) as Record<TColumnId, T[]>;
          setColumns(newColumns);
        }
      }
    },
    [columnIds, columns, findContainer, getItemValue, isColumn, setColumns, onMove, stopSteps],
  );

  const contextValue = useMemo(
    () => ({
      columns,
      getItemId: getItemValue,
      columnIds,
      activeId,
      setActiveId,
      findContainer,
      isColumn,
      modifiers,
    }),
    [columns, getItemValue, columnIds, activeId, findContainer, isColumn, modifiers],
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
        modifiers={modifiers}
        measuring={{
          droppable: {
            strategy: MeasuringStrategy.Always,
          },
        }}
        autoScroll={autoScroll}
        onDragStart={handleDragStart}
        onDragMove={trackSteps}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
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
  const { columnIds } = useContext(KanbanContext);

  const defaultProps = {
    "data-slot": "kanban-board",
    className: cn("grid gap-4", className),
    children: props.children,
  };

  return (
    <SortableContext items={columnIds} strategy={rectSortingStrategy}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </SortableContext>
  );
}

export interface KanbanColumnProps extends useRender.ComponentProps<"div"> {
  value: string;
  disabled?: boolean;
}

function KanbanColumn(props: KanbanColumnProps) {
  const isOverlay = useContext(IsOverlayContext);

  return isOverlay ? <KanbanOverlayColumn {...props} /> : <KanbanSortableColumn {...props} />;
}

function KanbanOverlayColumn({ value, className, render, ...props }: KanbanColumnProps) {
  const contextValue = useMemo(
    () => ({
      attributes: {} as DraggableAttributes,
      listeners: undefined,
      isDragging: true,
      disabled: false,
    }),
    [],
  );
  const defaultProps = {
    "data-slot": "kanban-column",
    "data-value": value,
    "data-dragging": true,
    className: cn("group/kanban-column flex flex-col", className),
    children: props.children,
  };

  return (
    <ColumnContext.Provider value={contextValue}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </ColumnContext.Provider>
  );
}

function KanbanSortableColumn({ value, className, render, disabled, ...props }: KanbanColumnProps) {
  const {
    setNodeRef,
    transform,
    transition,
    attributes,
    listeners,
    isDragging: isSortableDragging,
  } = useSortable({
    id: value,
    disabled,
    animateLayoutChanges,
  });

  const { activeId, isColumn } = useContext(KanbanContext);
  const isColumnDragging = activeId ? isColumn(activeId) : false;
  const contextValue = useMemo(
    () => ({ attributes, listeners, isDragging: isColumnDragging, disabled }),
    [attributes, disabled, isColumnDragging, listeners],
  );

  const style = {
    transition,
    transform: CSS.Transform.toString(transform),
  } as CSSProperties;

  const defaultProps = {
    "data-slot": "kanban-column",
    "data-value": value,
    "data-dragging": isSortableDragging,
    "data-disabled": disabled,
    ref: setNodeRef,
    style,
    className: cn(
      "group/kanban-column flex flex-col",
      isSortableDragging && "opacity-50 z-50",
      disabled && "opacity-50",
      className,
    ),
    children: props.children,
  };

  return (
    <ColumnContext.Provider value={contextValue}>
      {useRender({
        defaultTagName: "div",
        render,
        props: mergeProps<"div">(defaultProps, props),
      })}
    </ColumnContext.Provider>
  );
}

export interface KanbanColumnHandleProps extends useRender.ComponentProps<"div"> {
  cursor?: boolean;
}

function KanbanColumnHandle({
  className,
  render,
  cursor = true,
  ...props
}: KanbanColumnHandleProps) {
  const { attributes, listeners, isDragging, disabled } = useContext(ColumnContext);

  const defaultProps = {
    "data-slot": "kanban-column-handle",
    "data-dragging": isDragging,
    "data-disabled": disabled,
    ...attributes,
    ...listeners,
    className: cn(
      "opacity-0 transition-opacity group-hover/kanban-column:opacity-100",
      cursor && (isDragging ? "cursor-grabbing!" : "cursor-grab!"),
      className,
    ),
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
  disabled?: boolean;
}

function KanbanItem(props: KanbanItemProps) {
  const isOverlay = useContext(IsOverlayContext);

  return isOverlay ? <KanbanOverlayItem {...props} /> : <KanbanSortableItem {...props} />;
}

function KanbanOverlayItem({ value, className, render, ...props }: KanbanItemProps) {
  const contextValue = useMemo(
    () => ({
      attributes: {} as DraggableAttributes,
      listeners: undefined,
      isDragging: true,
      disabled: false,
    }),
    [],
  );
  const defaultProps = {
    "data-slot": "kanban-item",
    "data-value": value,
    "data-dragging": true,
    className: cn(className),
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

function KanbanSortableItem({ value, className, render, disabled, ...props }: KanbanItemProps) {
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
    disabled,
    animateLayoutChanges,
  });

  const { activeId, isColumn } = useContext(KanbanContext);
  const isItemDragging = activeId ? !isColumn(activeId) : false;
  const contextValue = useMemo(
    () => ({ attributes, listeners, setActivatorNodeRef, isDragging: isItemDragging, disabled }),
    [attributes, disabled, isItemDragging, listeners, setActivatorNodeRef],
  );

  const style = {
    transition,
    transform: CSS.Transform.toString(transform),
  } as CSSProperties;

  const defaultProps = {
    "data-slot": "kanban-item",
    "data-value": value,
    "data-dragging": isSortableDragging,
    "data-disabled": disabled,
    ref: setNodeRef,
    style,
    className: cn(isSortableDragging && "opacity-50 z-50", disabled && "opacity-50", className),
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

export interface KanbanItemHandleProps extends useRender.ComponentProps<"div"> {
  cursor?: boolean;
}

function KanbanItemHandle({ className, render, cursor = true, ...props }: KanbanItemHandleProps) {
  const { attributes, listeners, setActivatorNodeRef, isDragging, disabled } =
    useContext(ItemContext);

  const defaultProps = {
    "data-slot": "kanban-item-handle",
    "data-dragging": isDragging,
    "data-disabled": disabled,
    ref: setActivatorNodeRef,
    ...attributes,
    ...listeners,
    // Letting go of a held card ends in a click, which would follow a link under the finger. The
    // capture phase runs before dnd-kit ends the drag.
    onTouchEndCapture: (event: React.TouchEvent) => {
      if (isDragging) event.preventDefault();
    },
    className: cn(cursor && (isDragging ? "cursor-grabbing!" : "cursor-grab!"), className),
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

export interface KanbanOverlayProps extends Omit<
  React.ComponentProps<typeof DragOverlay>,
  "children"
> {
  children?:
    | ReactNode
    | ((params: { value: UniqueIdentifier; variant: "column" | "item" }) => ReactNode);
}

const overlayRendererSchema = z.function({
  input: [
    z.object({
      value: z.custom<UniqueIdentifier>(),
      variant: z.enum(["column", "item"]),
    }),
  ],
  output: z.custom<ReactNode>(),
});

function KanbanOverlay({ children, className, ...props }: KanbanOverlayProps) {
  const { activeId, isColumn, modifiers } = useContext(KanbanContext);
  const portalTarget = globalThis.document?.body;

  const getVariant = (): "column" | "item" => {
    if (!activeId) return "item";
    return isColumn(activeId) ? "column" : "item";
  };
  const variant = getVariant();

  const getContent = () => {
    if (!(activeId && children)) return null;
    const renderer = overlayRendererSchema.safeParse(children);
    return renderer.success ? renderer.data({ value: activeId, variant }) : (children as ReactNode);
  };
  const content = getContent();

  if (!portalTarget) return null;

  return createPortal(
    <DragOverlay
      dropAnimation={dropAnimationConfig}
      modifiers={modifiers}
      className={cn(activeId && "cursor-grabbing", className)}
      zIndex={Z_INDEX.dragOverlay}
      {...props}
    >
      <IsOverlayContext.Provider value={true}>{content}</IsOverlayContext.Provider>
    </DragOverlay>,
    portalTarget,
  );
}

export {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnHandle,
  KanbanItem,
  KanbanItemHandle,
  KanbanColumnContent,
  KanbanOverlay,
};
