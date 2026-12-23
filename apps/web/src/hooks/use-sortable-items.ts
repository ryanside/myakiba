import { KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import type { Active, DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { useCallback, useMemo, useRef, useState } from "react";
import type { AnimationEvent } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { centerKeyboardCoordinates, useDragOrder } from "@/hooks/use-drag-order";
import { toast } from "@/components/ui/toast";
import type { Saving } from "@/data/client";

interface SortableRecord {
  readonly id: string;
  readonly title: string;
}

export function useSortableItems<T extends SortableRecord>({
  items,
  totalCount,
  selectedIds,
  selectedLabel,
  fallbackLabel,
  screenReaderInstruction,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onMove,
  onClearSelection,
}: {
  readonly items: readonly T[];
  readonly totalCount: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly selectedLabel: string;
  readonly fallbackLabel: string;
  readonly screenReaderInstruction: string;
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly onLoadMore: () => Promise<{ readonly isFetchNextPageError: boolean }>;
  readonly onMove: (intent: PositionOrderInput) => Saving;
  readonly onClearSelection: () => void;
}) {
  const reducedMotion = useMotionPreference().reduce;
  const [entranceAnimationActive, setEntranceAnimationActive] = useState(!reducedMotion);
  if (reducedMotion && entranceAnimationActive) setEntranceAnimationActive(false);
  const [dndEpoch, setDndEpoch] = useState(0);
  const keyboardDrag = useRef(false);
  const loadingNextPage = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: centerKeyboardCoordinates }),
  );
  const itemIds = useMemo(() => items.map((item) => item.id), [items]);
  const titleById = useMemo(() => new Map(items.map((item) => [item.id, item.title])), [items]);
  const labelOf = useCallback(
    ({ id }: Active) => {
      const itemId = String(id);
      if (selectedIds.size > 1 && selectedIds.has(itemId)) {
        return `${selectedIds.size} ${selectedLabel}`;
      }
      return titleById.get(itemId) ?? fallbackLabel;
    },
    [fallbackLabel, selectedIds, selectedLabel, titleById],
  );

  const moveAndDeselect = useCallback(
    (intent: PositionOrderInput): Saving => {
      onClearSelection();
      return onMove(intent);
    },
    [onClearSelection, onMove],
  );
  const { dndContextProps, activeId, dropIndicator, overlayLabel, stop } = useDragOrder({
    ids: itemIds,
    totalCount,
    selectedIds,
    labelOf,
    instruction: screenReaderInstruction,
    onMove: moveAndDeselect,
  });
  const { onDragStart, onDragOver, onDragEnd } = dndContextProps;

  const handleDragStart = useCallback(
    (event: DragStartEvent): void => {
      setEntranceAnimationActive(false);
      keyboardDrag.current = event.activatorEvent instanceof KeyboardEvent;
      onDragStart(event);
    },
    [onDragStart],
  );

  const handleDragOver = useCallback(
    async (event: DragOverEvent): Promise<void> => {
      const { over } = event;
      onDragOver(event);
      if (
        !(keyboardDrag.current && over && hasNextPage) ||
        isFetchingNextPage ||
        loadingNextPage.current
      ) {
        return;
      }
      const hoveredIndex = itemIds.indexOf(String(over.id));
      if (hoveredIndex < itemIds.length - 2) return;

      loadingNextPage.current = true;
      const result = await onLoadMore();
      loadingNextPage.current = false;
      if (!(keyboardDrag.current && result.isFetchNextPageError)) return;

      setDndEpoch((epoch) => epoch + 1);
      keyboardDrag.current = false;
      stop();
      const toastId = toast.add({
        type: "error",
        title: "Could not load more. Your saved order has not changed.",
        actionProps: {
          children: "Retry",
          onClick() {
            toast.close(toastId);
            void onLoadMore();
          },
        },
      });
    },
    [hasNextPage, isFetchingNextPage, itemIds, onLoadMore, onDragOver, stop],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent): Promise<void> => {
      keyboardDrag.current = false;
      return onDragEnd(event);
    },
    [onDragEnd],
  );

  const handleDragCancel = useCallback((): void => {
    keyboardDrag.current = false;
    stop();
  }, [stop]);
  const finishEntranceAnimation = useCallback(() => setEntranceAnimationActive(false), []);
  // Every tile enters together, so the last one's animation ending finishes the entrance.
  const finishEntranceOnLastTile = useCallback((event: AnimationEvent<HTMLElement>): void => {
    if (event.target === event.currentTarget && event.animationName === "data-in") {
      setEntranceAnimationActive(false);
    }
  }, []);
  const lastItemId = itemIds.at(-1);

  return {
    itemIds,
    entranceAnimationActive,
    finishEntranceAnimation,
    entranceAnimationEnd: (id: string) =>
      id === lastItemId ? finishEntranceOnLastTile : undefined,
    dndEpoch,
    dndContextProps: {
      ...dndContextProps,
      sensors,
      onDragStart: handleDragStart,
      onDragOver: handleDragOver,
      onDragEnd: handleDragEnd,
      onDragCancel: handleDragCancel,
    },
    activeId,
    dropPlacement: (id: string) => (id === dropIndicator?.id ? dropIndicator.placement : undefined),
    overlayLabel,
  } as const;
}

export type SortableItems = ReturnType<typeof useSortableItems>;
