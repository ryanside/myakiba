import { useMutationState } from "@tanstack/react-query";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { LIST_PAGE_SIZE, MAX_LIST_BATCH_SIZE } from "@myakiba/contracts/lists/schema";
import type { ListInput, ListTarget } from "@myakiba/contracts/lists/schema";
import type { InferOk } from "better-result";
import { useMemo } from "react";
import {
  addTargetsToLists,
  createList,
  deleteLists,
  getList,
  getListMembers,
  getListOptionsForTargets,
  getLists,
  moveListMembers,
  moveLists,
  removeListMembers,
  removeTargetsFromList,
  updateList,
} from "@/queries/lists";
import {
  defineCommand,
  invalidate,
  offsetAfterLoaded,
  preload,
  rootedInfiniteRead,
  rootedRead,
} from "../client";
import { listMembersRemoved, movedToTrash } from "../deleted-words";
import { positionOrderCommand } from "../position-order";
import { patchCached } from "../row-edit";
import { offersUndo } from "../undo";
import { items } from "./item";

const overviewKey = ["lists", "overview"] as const;
const detailKey = (listId: string) => ["lists", "detail", listId] as const;
const membersKey = (listId: string) => [...detailKey(listId), "members"] as const;
const anyTargetOptions = { queryKey: ["lists", "target-options"] } as const;
const overview = { queryKey: overviewKey, exact: true } as const;
const commandSearch = { queryKey: ["app-command"] } as const;

export const lists = {
  overview: rootedInfiniteRead("lists", {
    key: () => overviewKey,
    loadPage: (_input: undefined, offset) => getLists(LIST_PAGE_SIZE, offset),
    nextOffset: offsetAfterLoaded,
    staleTime: 30_000,
  }),
  detail: rootedRead("lists", {
    key: detailKey,
    load: getList,
    staleTime: 30_000,
  }),
  chosen: rootedRead("lists", {
    key: detailKey,
    load: getList,
    staleTime: 30_000,
    retry: false,
  }),
  members: rootedInfiniteRead("lists", {
    key: membersKey,
    loadPage: (listId: string, offset) => getListMembers(listId, LIST_PAGE_SIZE, offset),
    nextOffset: offsetAfterLoaded,
    staleTime: 30_000,
  }),
  targetOptions: rootedRead("lists", {
    key: (targets: readonly ListTarget[]) => ["lists", "target-options", targets] as const,
    load: getListOptionsForTargets,
    staleTime: 30_000,
  }),
  /**
   * The Lists line's own targetOptions. It never retries, so a deleted Order's 404 does not
   * hold up the delete, and the Add to List dialog keeps its retries.
   */
  holding: rootedRead("lists", {
    key: (targets: readonly ListTarget[]) =>
      ["lists", "target-options", "holding", targets] as const,
    load: getListOptionsForTargets,
    staleTime: 30_000,
    retry: false,
  }),
};

export function itemListTargets(
  itemId: string,
  collectionItems: readonly { readonly id: string }[],
): ListTarget[] {
  return [
    { type: "item", id: itemId },
    ...collectionItems.map(({ id }): ListTarget => ({ type: "collectionItem", id })),
  ];
}

export function orderListTargets(orderId: string): ListTarget[] {
  return [{ type: "order", id: orderId }];
}

/** One options read takes at most MAX_LIST_BATCH_SIZE targets. */
export function listTargetBatches(targets: readonly ListTarget[]): ListTarget[][] {
  const batches: ListTarget[][] = [];
  for (let start = 0; start < targets.length; start += MAX_LIST_BATCH_SIZE) {
    batches.push(targets.slice(start, start + MAX_LIST_BATCH_SIZE));
  }
  return batches;
}

/** memberCount counts only the asked targets, not the whole List. */
export function listsHolding<List extends { readonly id: string; readonly memberCount: number }>(
  answers: readonly { readonly lists: readonly List[] }[],
): List[] {
  const held = new Set(
    answers.flatMap((answer) =>
      answer.lists.filter((list) => list.memberCount > 0).map(({ id }) => id),
    ),
  );
  return (answers[0]?.lists ?? []).filter(({ id }) => held.has(id));
}

export async function preloadItemLists(queryClient: QueryClient, externalId: number) {
  await Promise.all([
    preload(queryClient, items.detail, externalId),
    preload(queryClient, items.relatedCollection, externalId),
  ]);
  const detail = queryClient.getQueryData(items.detail.options(externalId).queryKey);
  const related = queryClient.getQueryData(items.relatedCollection.options(externalId).queryKey);
  if (!detail || !related) return;
  await Promise.all(
    listTargetBatches(itemListTargets(detail.item.id, related.collection)).map((batch) =>
      preload(queryClient, lists.holding, batch),
    ),
  );
}

export const listsMove = positionOrderCommand({
  family: "lists",
  queryKey: overviewKey,
  persist: moveLists,
  additionalInvalidations: [anyTargetOptions],
  failureTitle: "Failed to save List order",
});

export const listMembersMove = (listId: string) =>
  positionOrderCommand({
    family: "lists",
    queryKey: membersKey(listId),
    persist: (intent) => moveListMembers(listId, intent),
    additionalInvalidations: [overview],
    failureTitle: "Failed to save List order",
  });

const createListSpec = {
  invalidates: ["lists", "commandSearch"],
  refetchKeys: () => [overview, anyTargetOptions, commandSearch],
  persist: createList,
} as const;

export const createListCommand = defineCommand({
  ...createListSpec,
  failureToast: () => ({ title: "Failed to create list" }),
});

/** For a form that shows its own error. */
export const createListQuietlyCommand = defineCommand(createListSpec);

export const updateListCommand = defineCommand({
  invalidates: ["lists", "commandSearch"],
  refetchKeys: ({ listId }) => [
    overview,
    { queryKey: detailKey(listId), exact: true },
    anyTargetOptions,
    commandSearch,
  ],
  persist: ({ listId, ...input }: { readonly listId: string } & ListInput) =>
    updateList(listId, input),
  successTitle: () => "List updated",
  failureToast: () => ({ title: "Failed to update list" }),
});

export const deleteListsCommand = defineCommand({
  invalidates: ["lists", "commandSearch", "trash"],
  refetchKeys: () => [overview, anyTargetOptions, commandSearch, { queryKey: ["trash"] }],
  persist: (listIds: readonly string[]) => deleteLists(listIds),
  saved: async (queryClient, listIds) => {
    for (const listId of listIds) {
      queryClient.removeQueries({ queryKey: detailKey(listId) });
    }
  },
  sentOnce: offersUndo(movedToTrash({ one: "List", many: "Lists" })),
  failureToast: (listIds) => ({
    title: `Failed to delete ${listIds.length === 1 ? "List" : "Lists"}`,
  }),
  // Another tab may have deleted a ticked List, and the read takes its tick.
  failed: (queryClient) => {
    void invalidate(queryClient, overview);
  },
});

export const addTargetsToListsCommand = defineCommand({
  invalidates: ["lists"],
  refetchKeys: ({ listIds }) => [
    overview,
    anyTargetOptions,
    ...listIds.map((listId) => ({ queryKey: membersKey(listId), exact: true }) as const),
  ],
  persist: ({
    targets,
    listIds,
  }: {
    readonly targets: readonly ListTarget[];
    readonly listIds: readonly string[];
  }) => addTargetsToLists(targets, listIds),
});

export const removeTargetsFromListCommand = defineCommand({
  invalidates: ["lists"],
  refetchKeys: ({ listId }) => [
    overview,
    { queryKey: membersKey(listId), exact: true },
    anyTargetOptions,
  ],
  persist: ({
    targets,
    listId,
  }: {
    readonly targets: readonly ListTarget[];
    readonly listId: string;
  }) => removeTargetsFromList(targets, listId),
});

type MembersPage = InferOk<Awaited<ReturnType<typeof getListMembers>>>;
type MemberPages = InfiniteData<MembersPage>;

type MemberRemoval = { readonly listId: string; readonly memberIds: readonly string[] };

const MEMBER_REMOVALS = "list-member-removals";

function withoutMembers(list: MemberPages, memberIds: ReadonlySet<string>): MemberPages {
  const isKept = ({ id }: MembersPage["items"][number]) => !memberIds.has(id);
  const removed = list.pages.flatMap((page) => page.items).filter((member) => !isKept(member));
  if (removed.length === 0) return list;
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: page.items.filter(isKept),
      totalCount: page.totalCount - removed.length,
    })),
  };
}

/**
 * The List without the rows whose removal is still out. The cache keeps them until the server
 * confirms, so a failed removal shows its rows again where the List has them.
 */
export function useWaitingRemovals(
  listId: string,
  list: MemberPages | undefined,
): MemberPages | undefined {
  const removals = useMutationState({
    filters: { mutationKey: [MEMBER_REMOVALS], status: "pending" },
    select: ({ state }) => state.variables as MemberRemoval,
  });
  return useMemo(() => {
    const leaving = removals.filter((removal) => removal.listId === listId);
    return list && withoutMembers(list, new Set(leaving.flatMap(({ memberIds }) => memberIds)));
  }, [removals, listId, list]);
}

export const removeListMembersCommand = defineCommand({
  name: MEMBER_REMOVALS,
  invalidates: ["lists"],
  refetchKeys: ({ listId }) => [
    overview,
    { queryKey: membersKey(listId), exact: true },
    anyTargetOptions,
  ],
  persist: ({ listId, memberIds }: MemberRemoval) => removeListMembers(listId, memberIds),
  saved: async (queryClient, { listId, memberIds }) =>
    patchCached<MemberPages>(queryClient, membersKey(listId), (list) =>
      withoutMembers(list, new Set(memberIds)),
    ),
  sentOnce: offersUndo(listMembersRemoved),
  failureToast: () => ({ title: "Failed to remove from List" }),
  // Another tab may have removed a ticked List Member, and the read takes its tick.
  failed: (queryClient, { listId }) => {
    void invalidate(queryClient, { queryKey: membersKey(listId), exact: true });
  },
});
