import type { ListInput, ListTarget } from "@myakiba/contracts/lists/schema";
import { useNavigate } from "@tanstack/react-router";
import { recordDestination } from "@/components/record-link";
import { toast } from "@/components/ui/toast";
import { useRead, useResourceMutation, useRootedInfiniteRead } from "@/data/client";
import { usePositionOrderMutation } from "@/data/position-order";
import {
  addTargetsToListsCommand,
  createListCommand,
  createListQuietlyCommand,
  deleteListsCommand,
  listMembersMove,
  lists,
  listsMove,
  removeListMembersCommand,
  removeTargetsFromListCommand,
  updateListCommand,
} from "@/data/resources/lists";

export const TARGET_NOUNS = {
  item: "Item",
  collectionItem: "Collection Item",
  order: "Order",
} as const satisfies Record<ListTarget["type"], string>;

export function targetNoun(targets: readonly ListTarget[], count: number): string {
  const noun = TARGET_NOUNS[targets[0]?.type ?? "item"];
  return count === 1 ? noun : `${noun}s`;
}

export function useListsQuery() {
  return useRootedInfiniteRead(lists.overview);
}

export function useListQuery(listId: string) {
  return useRead(lists.detail, listId);
}

export function useListMembersQuery(listId: string) {
  return useRootedInfiniteRead(lists.members, listId);
}

export function everyIdOf({
  data,
  hasNextPage,
}: {
  readonly data:
    | { readonly pages: readonly { readonly items: readonly { readonly id: string }[] }[] }
    | undefined;
  readonly hasNextPage: boolean;
}): readonly string[] | undefined {
  if (hasNextPage) return undefined;
  return data?.pages.flatMap((page) => page.items.map(({ id }) => id));
}

export function useListOptionsForTargetsQuery(targets: readonly ListTarget[], enabled: boolean) {
  return useRead(lists.targetOptions, targets, { enabled: enabled && targets.length > 0 });
}

export function useListMutations({
  showCreateErrorToast = true,
  onListsDeleted,
}: {
  readonly showCreateErrorToast?: boolean;
  readonly onListsDeleted?: () => Promise<void>;
} = {}) {
  const navigate = useNavigate();

  const createMutation = useResourceMutation(
    showCreateErrorToast ? createListCommand : createListQuietlyCommand,
    {
      onSaved: (_input, created) => {
        const toastId = toast.add({
          type: "success",
          title: "List created",
          actionProps: {
            children: "Open List",
            onClick() {
              toast.close(toastId);
              void navigate(recordDestination({ kind: "list", id: created.id }));
            },
          },
        });
      },
    },
  );
  const updateMutation = useResourceMutation(updateListCommand);
  const deleteMutation = useResourceMutation(deleteListsCommand, {
    ...(onListsDeleted && { onSaved: onListsDeleted }),
  });

  return {
    createList: (input: ListInput) => createMutation.run(input),
    updateList: (input: { readonly listId: string } & ListInput) => updateMutation.run(input),
    deleteList: (listId: string) => deleteMutation.run([listId]),
    deleteLists: (listIds: ReadonlySet<string>) => deleteMutation.run([...listIds]),
    isDeleting: deleteMutation.isPending,
  } as const;
}

export function useMoveListsMutation() {
  return usePositionOrderMutation(listsMove);
}

function addedToLists(targets: readonly ListTarget[], listCount: number, addedCount: number) {
  if (addedCount === 0) {
    return { type: "info", title: `Already in ${listCount === 1 ? "that List" : "those Lists"}` };
  }
  const listLabel = `${listCount} ${listCount === 1 ? "List" : "Lists"}`;
  const alreadyThere = targets.length * listCount - addedCount;
  if (alreadyThere > 0) {
    return {
      type: "success",
      title: `Now in ${listLabel}`,
      description: `${addedCount} added, ${alreadyThere} ${alreadyThere === 1 ? "was" : "were"} already there.`,
    };
  }
  return {
    type: "success",
    title: `${targets.length} ${targetNoun(targets, targets.length)} added to ${listLabel}`,
  };
}

export function useAddTargetsToListsMutation() {
  const navigate = useNavigate();
  return useResourceMutation(addTargetsToListsCommand, {
    onSaved: ({ targets, listIds }, data) => {
      const toastId = toast.add({
        ...addedToLists(targets, listIds.length, data.addedCount),
        actionProps: {
          children: listIds.length === 1 ? "Open List" : "Open Lists",
          onClick() {
            toast.close(toastId);
            if (listIds.length === 1 && listIds[0] !== undefined) {
              void navigate(recordDestination({ kind: "list", id: listIds[0] }));
              return;
            }

            void navigate({ to: "/lists" });
          },
        },
      });
    },
  });
}

export function useRemoveTargetsFromListMutation(targets: readonly ListTarget[]) {
  const mutation = useResourceMutation(removeTargetsFromListCommand);
  return {
    run: (listId: string) => mutation.run({ targets, listId }),
    isPending: mutation.isPending,
    last: mutation.last,
  } as const;
}

export function useRemoveListMembersMutation(listId: string) {
  const mutation = useResourceMutation(removeListMembersCommand);
  return {
    run: (memberIds: readonly string[]) => mutation.run({ listId, memberIds }),
    isPending: mutation.isPending,
    variables: mutation.pendingInput?.memberIds,
  } as const;
}

export function useMoveListMembersMutation(listId: string) {
  return usePositionOrderMutation(listMembersMove(listId));
}
