import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import type { InferOk } from "better-result";
import { createElement } from "react";
import { LIST_PAGE_SIZE } from "@myakiba/contracts/lists/schema";
import type { PurgeBody, RestoreBody, Restored } from "@myakiba/contracts/trash/schema";
import { ToastLink } from "@/components/toast-link";
import type { ToastExtras } from "@/components/ui/toast";
import { formatCount } from "@/lib/list-text";
import { getTrash, purgeTrash, restoreTrash } from "@/queries/trash";
import { collectionWriteFamilies } from "../catalog";
import {
  defineCommand,
  itemsShifted,
  offsetAfterLoaded,
  rootedInfiniteRead,
  withReason,
} from "../client";

const trashKey = ["trash"] as const;

export const trash = {
  list: rootedInfiniteRead("trash", {
    key: () => trashKey,
    loadPage: (_input: undefined, offset) => getTrash(LIST_PAGE_SIZE, offset),
    nextOffset: offsetAfterLoaded,
    hasShifted: itemsShifted,
    staleTime: 30_000,
  }),
} as const;

export type TrashPage = InferOk<Awaited<ReturnType<typeof getTrash>>>;

async function takeRowsOut(queryClient: QueryClient, ids: readonly string[]) {
  await queryClient.cancelQueries({ queryKey: trashKey });
  const previous = queryClient.getQueryData<InfiniteData<TrashPage>>(trashKey);
  queryClient.setQueryData<InfiniteData<TrashPage>>(trashKey, (old) =>
    old
      ? {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.filter(({ id }) => !ids.includes(id)),
            totalCount: page.totalCount - ids.length,
          })),
        }
      : old,
  );
  return () => {
    queryClient.setQueryData(trashKey, previous);
  };
}

export const VIEW_TRASH: ToastExtras = {
  link: createElement(ToastLink, { destination: { to: "/trash" }, label: "View Trash" }),
};

export type Restore = {
  readonly body: RestoreBody;
  readonly title: string;
  readonly describe: (restored: Restored, isAll: boolean) => string | undefined;
  readonly countsItems?: boolean;
  readonly isInTrash?: true;
  readonly noticeId?: string;
};

const isPartial = ({ left, skipped }: Restored) =>
  left.length > 0 || Object.values(skipped).some((count) => count > 0);

function notAsItWas({ countsItems }: Restore, { skipped }: Restored): string {
  const { itemsInAnotherOrder, itemsGone, ordersGone, releasesGone, listPlaces } = skipped;
  const items = [
    [itemsInAnotherOrder, "stayed in another Order"],
    [itemsGone, "deleted since"],
    [ordersGone, "without Order"],
    [releasesGone, "without release"],
  ] as const;
  const clauses = items
    .filter(([count]) => count > 0)
    .map(([count, what], index) =>
      index === 0 && !countsItems
        ? `${formatCount(count, "item", "items")} ${what}`
        : `${count.toLocaleString()} ${what}`,
    );
  if (listPlaces > 0)
    clauses.push(`${formatCount(listPlaces, "List place", "List places")} not restored`);
  return clauses.join(", ");
}

function partialDescription(restore: Restore, restored: Restored): string {
  const leftCount = restored.left.length;
  const where = restore.isInTrash ? "in Trash" : "not restored";
  const records = [
    restore.describe(restored, false),
    leftCount > 0 && `${leftCount.toLocaleString()} ${where}`,
  ];
  return [records.filter(Boolean).join(", "), notAsItWas(restore, restored)]
    .filter((line) => line !== "")
    .map((line) => `${line}.`)
    .join("\n");
}

export const restoreTrashCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "background",
  persist: ({ body }: Restore) => restoreTrash(body),
  optimistic: async (queryClient, { body }) =>
    Result.ok("ids" in body ? await takeRowsOut(queryClient, body.ids) : null),
  successTitle: ({ title }, restored) => (isPartial(restored) ? undefined : title),
  successDescription: ({ describe }, restored) => describe(restored, true),
  warningToast: (restore, restored) =>
    isPartial(restored)
      ? {
          ...(restore.noticeId !== undefined && { id: restore.noticeId }),
          title: "Not fully restored",
          description: partialDescription(restore, restored),
          ...(restore.isInTrash && restored.left.length > 0 && { data: VIEW_TRASH }),
        }
      : undefined,
  failureToast: withReason(() => "Couldn't restore", "Hourly limit reached. Try again later."),
});

export const purgeTrashCommand = defineCommand({
  invalidates: ["trash"],
  networkMode: "always",
  persist: (body: PurgeBody) => purgeTrash(body),
  successTitle: (body) => ("all" in body ? "Trash emptied" : "Deleted forever"),
  failureToast: withReason((body) => ("all" in body ? "Couldn't empty Trash" : "Couldn't delete")),
});
