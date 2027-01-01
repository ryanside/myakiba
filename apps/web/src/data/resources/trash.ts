import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import type { InferOk } from "better-result";
import { createElement } from "react";
import { LIST_PAGE_SIZE } from "@myakiba/contracts/lists/schema";
import { TRASH_REASON_TEXT } from "@myakiba/contracts/trash/schema";
import type {
  PurgeBody,
  RestoreBody,
  Restored,
  TrashReason,
} from "@myakiba/contracts/trash/schema";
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

const SEVERAL_LEFT = {
  orderGone: "need their order restored first.",
  itemGone: "are no longer in your item database.",
  listGone: "need their List restored first.",
  recordGone: "need the record they belong to restored first.",
  unreadable: "can't be restored.",
} as const satisfies Record<TrashReason, string>;

const TRASH_REASONS = ["orderGone", "itemGone", "listGone", "recordGone", "unreadable"] as const;

function leftBecause(reason: TrashReason, left: Restored["left"]): string | null {
  const [first, ...others] = left.filter((record) => record.reason === reason);
  if (first === undefined) return null;
  return others.length === 0
    ? `${first.title}: ${TRASH_REASON_TEXT[reason]}`
    : `${(others.length + 1).toLocaleString()} ${SEVERAL_LEFT[reason]}`;
}

function missingFrom({ left, skipped }: Restored): readonly string[] {
  const { itemsInAnotherOrder, itemsGone, ordersGone, releasesGone, listPlaces } = skipped;
  const sentence = (count: number, one: string, many: string) =>
    count > 0 ? formatCount(count, one, many) : null;
  return [
    ...TRASH_REASONS.map((reason) => leftBecause(reason, left)),
    sentence(
      itemsInAnotherOrder,
      "item stayed in another order.",
      "items stayed in another order.",
    ),
    sentence(itemsGone, "item was deleted since.", "items were deleted since."),
    sentence(
      ordersGone,
      "item came back without its order.",
      "items came back without their order.",
    ),
    sentence(
      releasesGone,
      "item came back without its release.",
      "items came back without their release.",
    ),
    sentence(listPlaces, "place in a List didn't come back.", "places in Lists didn't come back."),
  ].filter((line) => line !== null);
}

export const VIEW_TRASH: ToastExtras = {
  link: createElement(ToastLink, { destination: { to: "/trash" }, label: "View Trash" }),
};

export type Restore = {
  readonly body: RestoreBody;
  readonly title: string;
  readonly describe: (restored: Restored, isAll: boolean) => string;
  readonly isInTrash?: true;
  readonly noticeId?: string;
};

export const restoreTrashCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "background",
  persist: ({ body }: Restore) => restoreTrash(body),
  optimistic: async (queryClient, { body }) =>
    Result.ok("ids" in body ? await takeRowsOut(queryClient, body.ids) : null),
  successTitle: ({ title }, restored) => (missingFrom(restored).length === 0 ? title : undefined),
  successDescription: ({ describe }, restored) => describe(restored, true),
  warningToast: ({ describe, isInTrash, noticeId }, restored) => {
    const missing = missingFrom(restored);
    return missing.length === 0
      ? undefined
      : {
          ...(noticeId !== undefined && { id: noticeId }),
          title: "Not fully restored",
          description: [describe(restored, false), ...missing].join("\n"),
          ...(isInTrash && restored.left.length > 0 && { data: VIEW_TRASH }),
        };
  },
  failureToast: withReason(
    () => "Couldn't restore",
    "You've restored a lot this hour. Try again later.",
  ),
});

export const purgeTrashCommand = defineCommand({
  invalidates: ["trash"],
  networkMode: "always",
  persist: (body: PurgeBody) => purgeTrash(body),
  successTitle: (body) => ("all" in body ? "Trash emptied" : "Deleted forever"),
  failureToast: withReason((body) => ("all" in body ? "Couldn't empty Trash" : "Couldn't delete")),
});
