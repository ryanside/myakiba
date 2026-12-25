import { closestCenter } from "@dnd-kit/core";
import type {
  Active,
  Announcements,
  ClientRect,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Saving } from "@/data/client";

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

const CENTER_TOLERANCE = 1;

type Point = { readonly x: number; readonly y: number };

const isAhead = (key: string, from: Point, to: Point): boolean =>
  (key === "ArrowLeft" && to.x < from.x - CENTER_TOLERANCE) ||
  (key === "ArrowRight" && to.x > from.x + CENTER_TOLERANCE) ||
  (key === "ArrowUp" && to.y < from.y - CENTER_TOLERANCE) ||
  (key === "ArrowDown" && to.y > from.y + CENTER_TOLERANCE);

const centerOf = ({ left, top, width, height }: ClientRect): Point => ({
  x: left + width / 2,
  y: top + height / 2,
});

export const centerKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context: { collisionRect, droppableRects, droppableContainers, over } },
) => {
  if (!ARROW_KEYS.has(event.code)) return;
  event.preventDefault();
  if (!collisionRect) return;

  const from = centerOf((over && droppableRects.get(over.id)) ?? collisionRect);
  let closest: (Point & { readonly distance: number }) | undefined;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const center = centerOf(rect);
    if (!isAhead(event.code, from, center)) continue;
    const distance = Math.hypot(center.x - from.x, center.y - from.y);
    if (!closest || distance < closest.distance) closest = { ...center, distance };
  }
  if (!closest) return;
  return {
    x: closest.x - collisionRect.width / 2,
    y: closest.y - collisionRect.height / 2,
  };
};

/**
 * Where the label lies without the drag's own move. dnd-kit measures the label's place once, at its
 * first render. A pointer that moved again before that has already moved the label, and dnd-kit
 * would keep it that far off for the whole drag.
 */
function measureLabel(label: HTMLElement): ClientRect {
  const { left, top, width, height } = label.getBoundingClientRect();
  const overlay = label.parentElement;
  const moved = new DOMMatrixReadOnly(overlay ? getComputedStyle(overlay).transform : "none");
  const x = left - moved.m41;
  const y = top - moved.m42;
  return { left: x, top: y, right: x + width, bottom: y + height, width, height };
}

const MEASURING = { dragOverlay: { measure: measureLabel } };

export function useDragOrder({
  ids,
  totalCount,
  selectedIds,
  labelOf,
  instruction,
  onMove,
}: {
  readonly ids: readonly string[];
  readonly totalCount: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly labelOf: (active: Active) => string;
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
    const keepSelectionOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", keepSelectionOnEscape, { capture: true });
    return () => window.removeEventListener("keydown", keepSelectionOnEscape, { capture: true });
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
      await onMove({ movedIds, anchorId, placement: from < to ? "after" : "before" });
    },
    [stop, ids, selectedIds, onMove],
  );

  return {
    dndContextProps: {
      accessibility: { announcements, screenReaderInstructions },
      collisionDetection: closestCenter,
      measuring: MEASURING,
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
