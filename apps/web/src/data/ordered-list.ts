import { useQueryClient } from "@tanstack/react-query";
import type { QueryClient, QueryFunctionContext, QueryKey } from "@tanstack/react-query";
import { MAX_ROWS_BY_ID, ORDERED_HEAD_ROWS } from "@myakiba/contracts/shared/ordered-list";
import { Result } from "better-result";
import { useCallback, useEffect, useEffectEvent, useMemo } from "react";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import type { ApiFailure } from "./api";
import type { Family, WritableFamily } from "./catalog";
import { invalidateFamilies, preload, useRead } from "./client";
import type { Rollback, RootedRead } from "./client";

export type OrderedIds = {
  readonly ids: readonly string[];
  readonly totalCount: number;
  readonly idsRead?: readonly string[];
};

export type RowRead<F extends Family, Row> = RootedRead<F, string, Row, ApiFailure>;

export const KEPT_FOR_BACK_MS = 30 * 60_000;

export async function loadOrdered<Row, List extends { readonly head: readonly Row[] }, Failure>(
  answer: Promise<Result<List, Failure>>,
  { client, signal }: Pick<QueryFunctionContext, "client" | "signal">,
  rowKey: (row: Row) => QueryKey,
): Promise<Result<Omit<List, "head">, Failure>> {
  const answered = await answer;
  return answered.map(({ head, ...ordered }) => {
    if (!signal.aborted) for (const row of head) client.setQueryData(rowKey(row), row);
    return ordered;
  });
}

type Batch<Row, Failure> = {
  readonly ids: string[];
  readonly rows: Promise<Result<ReadonlyMap<string, Row>, Failure>>;
};

export function batchedLoad<Row, Failure>({
  load,
  idOf,
  gone,
}: {
  readonly load: (ids: readonly string[]) => Promise<Result<readonly Row[], Failure>>;
  readonly idOf: (row: Row) => string;
  readonly gone: () => Failure;
}): (id: string) => Promise<Result<Row, Failure>> {
  let open: Batch<Row, Failure> | null = null;

  const openBatch = (): Batch<Row, Failure> => {
    const ids: string[] = [];
    const loadAll = async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      if (open === batch) open = null;
      const loaded = await load(ids);
      return loaded.map((rows) => new Map(rows.map((row) => [idOf(row), row] as const)));
    };
    const batch: Batch<Row, Failure> = { ids, rows: loadAll() };
    return batch;
  };

  return async (id) => {
    if (open === null || open.ids.length === MAX_ROWS_BY_ID) open = openBatch();
    const batch = open;
    batch.ids.push(id);
    const loaded = await batch.rows;
    return loaded.andThen((rows): Result<Row, Failure> => {
      const row = rows.get(id);
      return row === undefined ? Result.err(gone()) : Result.ok(row);
    });
  };
}

export const rowsById = <Row>(
  load: (ids: readonly string[]) => Promise<Result<readonly Row[], ApiFailure>>,
  idOf: (row: Row) => string,
  gone: string,
) => ({
  load: batchedLoad({
    load,
    idOf,
    gone: (): ApiFailure => new ApiNotFound({ body: undefined, message: gone }),
  }),
  staleTime: 30_000,
  gcTime: KEPT_FOR_BACK_MS,
  retry: (failures: number, error: Error) => failures < 3 && !ApiNotFound.is(error),
});

const idsAsRead = ({ ids, idsRead = ids }: OrderedIds): readonly string[] => idsRead;

export function useLatestCompleteIds(
  queryKey: QueryKey,
  {
    data,
    dataUpdatedAt,
    isPlaceholderData,
  }: {
    readonly data: (OrderedIds & { readonly totalCount: number }) | undefined;
    readonly dataUpdatedAt: number;
    readonly isPlaceholderData: boolean;
  },
  isFiltered: boolean,
): readonly string[] | undefined {
  const isNewestRead = useQueryClient()
    .getQueryCache()
    .findAll({ queryKey })
    .every(({ state }) => state.dataUpdatedAt <= dataUpdatedAt);
  if (!data || isPlaceholderData || isFiltered || !isNewestRead) return undefined;
  return data.ids.length === data.totalCount ? idsAsRead(data) : undefined;
}

export async function dropIds(
  queryClient: QueryClient,
  queryKey: QueryKey,
  dropped: ReadonlySet<string>,
): Promise<Rollback> {
  await queryClient.cancelQueries({ queryKey });
  const show = (isShown: (id: string, shown: ReadonlySet<string>) => boolean) =>
    queryClient.setQueriesData<OrderedIds>({ queryKey }, (list) => {
      if (!list) return list;
      const { ids: before, idsRead = before } = list;
      const shown = new Set(before);
      const ids = idsRead.filter((id) => isShown(id, shown));
      return { ...list, ids, idsRead, totalCount: list.totalCount + ids.length - before.length };
    });
  show((id, shown) => shown.has(id) && !dropped.has(id));
  return () => {
    show((id, shown) => shown.has(id) || dropped.has(id));
  };
}

export type ShowRow<Row> = (loaded: Row) => Row;

const asLoaded = <Row>(loaded: Row): Row => loaded;

export function useRow<F extends WritableFamily, Row>(
  read: RowRead<F, Row>,
  id: string,
  showRow: ShowRow<Row> = asLoaded,
) {
  const queryClient = useQueryClient();
  const { data, isError } = useRead(read, id);
  const retry = useCallback(
    () => invalidateFamilies(queryClient, [read.family]),
    [queryClient, read],
  );
  const row = useMemo(() => (data === undefined ? undefined : showRow(data)), [data, showRow]);
  return { row, failed: isError && data === undefined, retry } as const;
}

const blockOf = (index: number): number => Math.floor(index / ORDERED_HEAD_ROWS);

export const NO_IDS: readonly string[] = [];

export function useReadAhead<F extends Family, Row>(
  read: RowRead<F, Row>,
  ids: readonly string[],
  first: number,
  last: number,
): void {
  const queryClient = useQueryClient();
  const from = blockOf(first);
  const to = blockOf(last) + 1;
  const isLoaded = ids.length > 0;
  const loadBlocks = useEffectEvent((fromBlock: number, toBlock: number) => {
    const shown = ids.slice(fromBlock * ORDERED_HEAD_ROWS, (toBlock + 1) * ORDERED_HEAD_ROWS);
    for (const id of shown) void preload(queryClient, read, id);
  });
  useEffect(() => {
    if (isLoaded) loadBlocks(from, to);
  }, [isLoaded, from, to]);
}
