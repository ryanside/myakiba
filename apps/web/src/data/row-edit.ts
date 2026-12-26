import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

export function patchCached<Data>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  patch: (data: Data) => Data,
): void {
  const readAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt;
  if (readAt === undefined) return;
  queryClient.setQueryData<Data>(queryKey, (data) => data && patch(data), { updatedAt: readAt });
}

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

type UnsavedPrice = { readonly id: string; readonly price: number; before: number };

const unsavedEdits = new WeakMap<
  Query,
  { readonly readAt: number; readonly edits: UnsavedPrice[] }
>();

function editsSinceRead(query: Query): UnsavedPrice[] {
  const readAt = query.state.dataUpdatedAt;
  const known = unsavedEdits.get(query);
  if (known?.readAt === readAt) return known.edits;
  const edits: UnsavedPrice[] = [];
  unsavedEdits.set(query, { readAt, edits });
  return edits;
}

export function layPrice(
  queryClient: QueryClient,
  queryKey: QueryKey,
  { id, price }: { readonly id: string; readonly price: number },
  shown: number,
) {
  const query = queryClient.getQueryCache().find({ queryKey, exact: true });
  const edits = query ? editsSinceRead(query) : [];
  const before = edits.findLast((other) => other.id === id)?.price ?? shown;
  const edit: UnsavedPrice = { id, price, before };
  edits.push(edit);
  return {
    before,
    /** The price to go back to, or undefined when a newer edit covers this one. */
    takeOff: (): number | undefined => {
      const place = edits.indexOf(edit);
      const cover = edits.slice(place + 1).find((other) => other.id === id);
      edits.splice(place, 1);
      if (!cover) return edit.before;
      cover.before = edit.before;
    },
  };
}
