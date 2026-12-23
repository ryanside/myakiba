import type { QueryClient, QueryFilters, QueryKey } from "@tanstack/react-query";
import { withoutEdit } from "@/lib/changed-fields";

/** Changes a cached query and keeps the time it was read, so that time moves only when a read lands. */
export function patchCached<Data>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  patch: (data: Data) => Data,
): void {
  const readAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt;
  if (readAt === undefined) return;
  queryClient.setQueryData<Data>(queryKey, (data) => data && patch(data), { updatedAt: readAt });
}

/**
 * Shows an unsaved change in a cached query, and returns what takes it out again. A read that
 * landed since has replaced the change already, so the undo then does nothing.
 */
export function patchUntilRead<Data>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  patch: (data: Data) => Data,
): (undo: (data: Data) => Data) => void {
  const readAt = () => queryClient.getQueryState(queryKey)?.dataUpdatedAt;
  const patchedRead = readAt();
  patchCached(queryClient, queryKey, patch);
  return (undo) => {
    if (readAt() === patchedRead) patchCached(queryClient, queryKey, undo);
  };
}

/**
 * Shows an unsaved edit of one row in every cached query that matches, and returns what takes it
 * back. That leaves alone each field a read or another save has written since.
 */
export function editCachedRow<Data, Row extends { readonly id: string }>(
  queryClient: QueryClient,
  filters: QueryFilters,
  mapRows: (data: Data, edit: (row: Row) => Row) => Data,
  change: Partial<Row> & Pick<Row, "id">,
): () => void {
  const undos = queryClient.getQueriesData<Data>(filters).map(([queryKey]) => {
    let before: Row | undefined;
    const patch = (edit: (row: Row) => Row) =>
      patchCached<Data>(queryClient, queryKey, (data) =>
        mapRows(data, (row) => (row.id === change.id ? edit(row) : row)),
      );
    patch((row) => {
      before = row;
      return { ...row, ...change };
    });
    return () => patch((row) => (before ? withoutEdit(row, change, before) : row));
  });
  return () => {
    for (const undo of undos) undo();
  };
}
