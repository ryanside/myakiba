import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import type { InferOk } from "better-result";
import { LIST_PAGE_SIZE } from "@myakiba/contracts/lists/schema";
import { TRASH_REASON_TEXT } from "@myakiba/contracts/trash/schema";
import type { PurgeBody, RestoreBody, Restored } from "@myakiba/contracts/trash/schema";
import { getTrash, purgeTrash, restoreTrash } from "@/queries/trash";
import { shownMessageOf } from "../api";
import { collectionWriteFamilies } from "../catalog";
import { cancelFamilies, defineCommand, offsetAfterLoaded, rootedInfiniteRead } from "../client";

const trashKey = ["trash"] as const;

export const trash = {
  list: rootedInfiniteRead("trash", {
    key: () => trashKey,
    loadPage: (_input: undefined, offset) => getTrash(LIST_PAGE_SIZE, offset),
    nextOffset: offsetAfterLoaded,
    staleTime: 30_000,
  }),
} as const;

type TrashPage = InferOk<Awaited<ReturnType<typeof getTrash>>>;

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

/** The most rows a toast names one by one. */
const NAMED_ROWS = 3;

/** What a restore could not bring back and why, one sentence a line. It is empty when all came back. */
function missingFrom({ left, skipped }: Restored): readonly string[] {
  const { itemsInAnotherOrder, itemsGone, ordersGone, releasesGone, listPlaces } = skipped;
  const sentence = (count: number, one: string, many: string) => {
    if (count <= 0) return [];
    return [count === 1 ? one : `${count} ${many}`];
  };
  return [
    ...left
      .slice(0, NAMED_ROWS)
      .map(({ title, reason }) => `${title}: ${TRASH_REASON_TEXT[reason]}`),
    ...sentence(left.length - NAMED_ROWS, "1 more didn't come back.", "more didn't come back."),
    ...sentence(
      itemsInAnotherOrder,
      "1 item is in another order now, so it stayed there.",
      "items are in other orders now, so they stayed there.",
    ),
    ...sentence(
      itemsGone,
      "1 item was deleted since, so it didn't come back.",
      "items were deleted since, so they didn't come back.",
    ),
    ...sentence(
      ordersGone,
      "1 item came back outside an order, because its order is gone.",
      "items came back outside an order, because their orders are gone.",
    ),
    ...sentence(
      releasesGone,
      "1 item came back without its release, which is gone.",
      "items came back without their releases, which are gone.",
    ),
    ...sentence(
      listPlaces,
      "1 place in a List didn't come back, because the List or the record is gone.",
      "places in Lists didn't come back, because the List or the record is gone.",
    ),
  ];
}

export type Restore = {
  readonly body: RestoreBody;
  /** What to say once everything is back. */
  readonly title: string;
  /** Names the one record this is for, or counts what came back of several, which may not be all. */
  readonly describe: (restored: Restored, isAll: boolean) => string;
  /** The id of the notice that says what stayed, for a caller that closes it later. */
  readonly noticeId?: string;
};

export const restoreTrashCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "background",
  persist: ({ body }: Restore) => restoreTrash(body),
  optimistic: async (queryClient, { body }) =>
    Result.ok("ids" in body ? await takeRowsOut(queryClient, body.ids) : null),
  saved: (queryClient) => cancelFamilies(queryClient, collectionWriteFamilies),
  successTitle: ({ title }, restored) => (missingFrom(restored).length === 0 ? title : undefined),
  successDescription: ({ describe }, restored) => describe(restored, true),
  warningToast: ({ describe, noticeId }, restored) => {
    const missing = missingFrom(restored);
    return missing.length === 0
      ? undefined
      : {
          ...(noticeId !== undefined && { id: noticeId }),
          title: "Not fully restored",
          description: [describe(restored, false), ...missing].join("\n"),
          timeout: 0,
        };
  },
  failureToast: (_input, failure) => ({
    title: "Couldn't restore",
    description: shownMessageOf(failure),
  }),
});

export const purgeTrashCommand = defineCommand({
  invalidates: ["trash"],
  networkMode: "always",
  persist: (body: PurgeBody) => purgeTrash(body),
  successTitle: (body) => ("all" in body ? "Trash emptied" : "Deleted forever"),
  failureToast: (body, failure) => ({
    title: "all" in body ? "Couldn't empty Trash" : "Couldn't delete",
    description: shownMessageOf(failure),
  }),
});
