import type { Query, QueryClient, QueryFilters, QueryKey } from "@tanstack/react-query";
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

type UnsavedEdit = { readonly change: { readonly id: string }; before: object };

/** The unsaved edits of each cached query since its last read, oldest first. */
const unsavedEdits = new WeakMap<
  Query,
  { readonly readAt: number; readonly edits: UnsavedEdit[] }
>();

function editsSinceRead(query: Query): UnsavedEdit[] {
  const readAt = query.state.dataUpdatedAt;
  const known = unsavedEdits.get(query);
  if (known?.readAt === readAt) return known.edits;
  const edits: UnsavedEdit[] = [];
  unsavedEdits.set(query, { readAt, edits });
  return edits;
}

/**
 * Lays an unsaved edit of one row over the older ones a cached query holds. `before` is the row
 * under it. `takeOff` answers what to put back once the edit fails: a field that a newer edit covers
 * is left out, and that edit then puts back what was under this one.
 */
export function layEdit<Row extends { readonly id: string }>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  change: Partial<Row> & Pick<Row, "id">,
  shown: Row,
) {
  const query = queryClient.getQueryCache().find({ queryKey, exact: true });
  const edits = query ? editsSinceRead(query) : [];
  const ofRow = () => edits.filter((other) => other.change.id === change.id);
  const before: Row = Object.assign({}, shown, ...ofRow().map((older) => older.change));
  const edit: UnsavedEdit = { change, before };
  edits.push(edit);
  return {
    before,
    takeOff: (): Partial<Row> => {
      const newer = ofRow().slice(ofRow().indexOf(edit) + 1);
      edits.splice(edits.indexOf(edit), 1);
      const uncovered: [string, unknown][] = [];
      for (const [field, value] of Object.entries(edit.before)) {
        if (!(field in change)) continue;
        const cover = newer.find((other) => field in other.change);
        if (cover) cover.before = { ...cover.before, [field]: value };
        else uncovered.push([field, value]);
      }
      return Object.fromEntries(uncovered) as Partial<Row>;
    },
  };
}

/**
 * Shows an unsaved edit of one row in every cached query that matches, and returns what takes it
 * back. That leaves alone each field a read or another edit has written since.
 */
export function editCachedRow<Data, Row extends { readonly id: string }>(
  queryClient: QueryClient,
  filters: QueryFilters,
  mapRows: (data: Data, edit: (row: Row) => Row) => Data,
  change: Partial<Row> & Pick<Row, "id">,
): () => void {
  const undos = queryClient.getQueriesData<Data>(filters).map(([queryKey]) => {
    let takeOff: (() => Partial<Row>) | undefined;
    const patch = (edit: (row: Row) => Row) =>
      patchCached<Data>(queryClient, queryKey, (data) =>
        mapRows(data, (row) => (row.id === change.id ? edit(row) : row)),
      );
    patch((row) => {
      ({ takeOff } = layEdit(queryClient, queryKey, change, row));
      return { ...row, ...change };
    });
    return () => {
      const before = takeOff?.();
      if (before) patch((row) => withoutEdit(row, change, before));
    };
  });
  return () => {
    for (const undo of undos) undo();
  };
}
