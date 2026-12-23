import { closestCenter } from "@dnd-kit/core";
import type {
  Active,
  Announcements,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Saving } from "@/data/client";

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

// The overlay can be wider than a tile. Compare centers with a 1 px tolerance so
// Chrome's subpixel centering cannot select the tile already under the label.
export const centerKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context: { collisionRect, droppableRects, droppableContainers, over } },
) => {
  if (!ARROW_KEYS.has(event.code)) return;
  event.preventDefault();
  if (!collisionRect) return;

  // A handle can sit away from its row's centre, so the first key counts from the row too.
  const from = (over && droppableRects.get(over.id)) ?? collisionRect;
  const fromX = from.left + from.width / 2;
  const fromY = from.top + from.height / 2;
  let closest: { readonly x: number; readonly y: number; readonly distance: number } | undefined;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const ahead =
      (event.code === "ArrowLeft" && x < fromX - 1) ||
      (event.code === "ArrowRight" && x > fromX + 1) ||
      (event.code === "ArrowUp" && y < fromY - 1) ||
      (event.code === "ArrowDown" && y > fromY + 1);
    const distance = Math.hypot(x - fromX, y - fromY);
    if (ahead && (!closest || distance < closest.distance)) closest = { x, y, distance };
  }
  if (!closest) return;
  return {
    x: closest.x - collisionRect.width / 2,
    y: closest.y - collisionRect.height / 2,
  };
};

/**
 * Dragging rows of one list into another order. A selected row brings the whole selection. The
 * drop names the row it lands on, so the list may hold rows that are not on the page.
 */
export function useDragOrder({
  ids,
  totalCount,
  selectedIds,
  labelOf,
  instruction,
  onMove,
}: {
  /** Every row's id, in order. */
  readonly ids: readonly string[];
  readonly totalCount: number;
  readonly selectedIds: ReadonlySet<string>;
  /** What is in hand, such as a title or "3 orders". */
  readonly labelOf: (active: Active) => string;
  /** How to drag with the keyboard, for a screen reader. */
  readonly instruction: string;
  readonly onMove: (move: PositionOrderInput) => Saving | Promise<void>;
}) {
  const [drag, setDrag] = useState<{ readonly activeId: string; readonly label: string }>();
  const [overId, setOverId] = useState<string>();
  const activeId = drag?.activeId;

  const stop = useCallback((): void => {
    setDrag(undefined);
    setOverId(undefined);
  }, []);

  const isDragging = activeId !== undefined;
  useEffect(() => {
    if (!isDragging) return;
    // Escape gives up the drag and nothing else, such as the selection in hand.
    const keepEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", keepEscape, { capture: true });
    return () => window.removeEventListener("keydown", keepEscape, { capture: true });
  }, [isDragging]);

  const dropIndicator = useMemo(() => {
    if (activeId === undefined || overId === undefined || activeId === overId) return null;
    if (selectedIds.has(activeId) && selectedIds.has(overId)) return null;
    const from = ids.indexOf(activeId);
    const to = ids.indexOf(overId);
    if (from === -1 || to === -1) return null;
    return { id: overId, placement: from < to ? ("after" as const) : ("before" as const) };
  }, [activeId, overId, selectedIds, ids]);

  const announcements = useMemo<Announcements>(() => {
    const placeOf = (id: string | number) =>
      `position ${ids.indexOf(String(id)) + 1} of ${totalCount}`;
    return {
      onDragStart: ({ active }) => `Picked up ${labelOf(active)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${labelOf(active)} is over ${placeOf(over.id)}.`
          : `${labelOf(active)} is no longer over a drop target.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `Dropped ${labelOf(active)} at ${placeOf(over.id)}.`
          : `Movement cancelled for ${labelOf(active)}.`,
      onDragCancel: ({ active }) => `Movement cancelled for ${labelOf(active)}.`,
    };
  }, [labelOf, ids, totalCount]);
  const screenReaderInstructions = useMemo(() => ({ draggable: instruction }), [instruction]);

  const start = useCallback(
    ({ active }: DragStartEvent): void =>
      setDrag({ activeId: String(active.id), label: labelOf(active) }),
    [labelOf],
  );
  const moveOver = useCallback(
    ({ over }: DragOverEvent): void => setOverId(over ? String(over.id) : undefined),
    [],
  );
  const drop = useCallback(
    async ({ active, over }: DragEndEvent): Promise<void> => {
      stop();
      if (!over) return;
      const draggedId = String(active.id);
      const anchorId = String(over.id);
      const from = ids.indexOf(draggedId);
      const to = ids.indexOf(anchorId);
      if (from === -1 || to === -1) return;
      const movedIds = selectedIds.has(draggedId)
        ? ids.filter((id) => selectedIds.has(id))
        : [draggedId];
      if (movedIds.includes(anchorId)) return;
      // A failed move restores the saved order and says why itself.
      await onMove({ movedIds, anchorId, placement: from < to ? "after" : "before" });
    },
    [stop, ids, selectedIds, onMove],
  );

  return {
    dndContextProps: {
      accessibility: { announcements, screenReaderInstructions },
      collisionDetection: closestCenter,
      onDragStart: start,
      onDragOver: moveOver,
      onDragEnd: drop,
      onDragCancel: stop,
    },
    activeId,
    dropIndicator,
    overlayLabel: drag?.label ?? null,
    stop,
  } as const;
}
