import type { QueryClient, QueryFilters } from "@tanstack/react-query";
import { restoreFieldsStillShowing } from "@/lib/changed-fields";

export function editCachedRow<Data, Row extends { readonly id: string }>(
  queryClient: QueryClient,
  filters: QueryFilters,
  mapRows: (data: Data, edit: (row: Row) => Row) => Data,
  change: Partial<Row> & Pick<Row, "id">,
): () => void {
  const undos = queryClient.getQueriesData<Data>(filters).map(([queryKey]) => {
    let before: Row | undefined;
    const patch = (edit: (row: Row) => Row) =>
      queryClient.setQueryData<Data>(
        queryKey,
        (data) => data && mapRows(data, (row) => (row.id === change.id ? edit(row) : row)),
      );
    patch((row) => {
      before = row;
      return { ...row, ...change };
    });
    return () => patch((row) => (before ? restoreFieldsStillShowing(row, change, before) : row));
  });
  return () => {
    for (const undo of undos) undo();
  };
}
