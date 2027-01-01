import { TrashIcon } from "@/components/icons/trash-icon";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { InfiniteListStatus } from "@/components/lists/infinite-list-status";
import { PageHeader } from "@/components/page-header";
import { LoadError, STATE_ICON_CLASS_NAME, STATE_PANEL_CLASS_NAME } from "@/components/page-states";
import { TrashListRow } from "@/components/trash/trash-row";
import type { TrashRow } from "@/components/trash/trash-row";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { PurgeBody } from "@myakiba/contracts/trash/schema";
import type { Saving } from "@/data/client";
import {
  loadedRows,
  preload,
  preloadPage,
  useLoadMore,
  useResourceMutation,
  useRootedInfiniteRead,
} from "@/data/client";
import { purgeTrashCommand, restoreTrashCommand, trash } from "@/data/resources/trash";

export const Route = createFileRoute("/(app)/trash")({
  loader: ({ context: { queryClient }, cause }) =>
    preloadPage(cause, () => [preload(queryClient, trash.list)]),
  component: RouteComponent,
  head: () => ({
    meta: [
      { name: "description", content: "Deleted orders, items and Lists" },
      { title: "Trash - myakiba" },
    ],
  }),
});

const PANEL_CLASS_NAME = "divide-y overflow-hidden rounded-2xl border bg-background/70";

const pageContent = () => document.querySelector<HTMLElement>("#main-content");

function RouteComponent(): React.JSX.Element {
  const query = useRootedInfiniteRead(trash.list);
  const rows = loadedRows(query.data?.pages);
  const loadFailed = query.isError && !query.data;
  const restoreMutation = useResourceMutation(restoreTrashCommand);
  const purgeMutation = useResourceMutation(purgeTrashCommand);
  const [purging, setPurging] = useState<TrashRow | null>(null);
  const [emptying, setEmptying] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const handleLoadMore = useLoadMore(query);
  const nextFocus = useRef<HTMLElement | null>(null);
  const takeNextFocus = () => {
    const next = nextFocus.current;
    nextFocus.current = null;
    return next ?? true;
  };

  const besideRow = ({ id }: TrashRow): HTMLElement | null => {
    const buttons = list.current?.querySelectorAll<HTMLElement>("[data-restore]") ?? [];
    const index = rows.findIndex((row) => row.id === id);
    return buttons[index + 1] ?? buttons[index - 1] ?? pageContent();
  };

  const restore = async (row: TrashRow) => {
    const beside = besideRow(row);
    const pressed = document.activeElement;
    const restored = await restoreMutation.run({
      body: { ids: [row.id] },
      title: "Restored",
      describe: () => row.title,
    });
    const stayed = [pressed, document.body].includes(document.activeElement);
    if (restored.isOk() && stayed) beside?.focus();
  };
  const purge = async (body: PurgeBody, next: HTMLElement | null): Saving => {
    const purged = await purgeMutation.run(body);
    if (purged.isOk()) nextFocus.current = next;
    return purged;
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6" aria-busy={query.isPending}>
      <PageHeader
        title="Trash"
        meta="What you delete stays here for 30 days."
        actions={
          rows.length > 0 ? (
            <Button variant="outline" onClick={() => setEmptying(true)}>
              Empty Trash
            </Button>
          ) : null
        }
      />

      {query.isPending ? (
        <div className={PANEL_CLASS_NAME} aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
              <Skeleton className="size-4" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20" />
            </div>
          ))}
        </div>
      ) : null}

      {loadFailed ? <LoadError title="Couldn't load Trash" error={query.error} /> : null}

      {query.data && rows.length === 0 ? (
        <Empty className={STATE_PANEL_CLASS_NAME}>
          <EmptyHeader>
            <EmptyMedia className={STATE_ICON_CLASS_NAME}>
              <TrashIcon className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Trash is empty</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}

      {rows.length > 0 ? (
        <ul ref={list} aria-label="Deleted" className={PANEL_CLASS_NAME}>
          {rows.map((row) => (
            <TrashListRow
              key={row.id}
              row={row}
              onRestore={() => restore(row)}
              onDeleteForever={() => setPurging(row)}
            />
          ))}
        </ul>
      ) : null}

      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title="Empty Trash?"
        description="Everything in it will be deleted forever."
        confirmLabel="Empty Trash"
        finalFocus={takeNextFocus}
        onConfirm={() => purge({ all: true }, pageContent())}
      />
      <ConfirmDialog
        open={purging !== null}
        onOpenChange={(open) => {
          if (!open) setPurging(null);
        }}
        title="Delete forever?"
        description={`${purging?.title ?? ""} can't be restored after this.`}
        confirmLabel="Delete forever"
        finalFocus={takeNextFocus}
        onConfirm={() => purge({ ids: purging ? [purging.id] : [] }, purging && besideRow(purging))}
      />

      {rows.length > 0 ? (
        <InfiniteListStatus
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          isFetchNextPageError={query.isFetchNextPageError || query.isRefetchError}
          disabled={query.isRefetching || restoreMutation.isPending || purgeMutation.isPending}
          onLoadMore={handleLoadMore}
        />
      ) : null}
    </div>
  );
}
