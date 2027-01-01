import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { useEffect } from "react";
import type { Saving } from "@/data/client";
import { movedToTrash } from "../../test/deleted";
import { finishRefresh, mockItemRefresh } from "../../test/item-refresh";

type ServerList = { id: string; title: string };

const LISTS: ServerList[] = [
  { id: "l1", title: "Grails" },
  { id: "l2", title: "Preorders" },
  { id: "l3", title: "Shelf" },
];

const server = {
  lists: [...LISTS],
  listRequests: 0,
  heldOrderPatch: [] as (() => void)[],
  members: {} as Record<string, string[]>,
  fetches: [] as string[],
  heldSaves: [] as (() => void)[],
  failSaves: false,
  holdFetches: false,
  heldFetches: [] as (() => void)[],
  writes: [] as string[],
  failWrites: false,
  addedCount: undefined as number | undefined,
};

const written = async <Data,>(label: string, data: Data) => {
  server.writes.push(label);
  return server.failWrites
    ? { data: null, error: { status: 500, value: `${label} failed` } }
    : { data, error: null };
};

function applyMove({ movedIds, anchorId, placement }: PositionOrderInput) {
  const moved = server.lists.filter((list) => movedIds.includes(list.id));
  const remaining = server.lists.filter((list) => !movedIds.includes(list.id));
  const insertionIndex =
    remaining.findIndex((list) => list.id === anchorId) + (placement === "after" ? 1 : 0);
  server.lists = [
    ...remaining.slice(0, insertionIndex),
    ...moved,
    ...remaining.slice(insertionIndex),
  ];
}

function applyMemberMove(listId: string, { movedIds, anchorId, placement }: PositionOrderInput) {
  const ids = server.members[listId] ?? [];
  const remaining = ids.filter((id) => !movedIds.includes(id));
  const insertionIndex = remaining.indexOf(anchorId ?? "") + (placement === "after" ? 1 : 0);
  server.members[listId] = [
    ...remaining.slice(0, insertionIndex),
    ...movedIds,
    ...remaining.slice(insertionIndex),
  ];
}

const listEndpoint = ({ listId }: { listId: string }) => ({
  put: async (input: { title: string }) => written(`update ${listId}`, { id: listId, ...input }),
  get: async () => {
    server.fetches.push(`${listId} detail`);
    return {
      data: { id: listId, title: listId, description: "" },
      error: null,
    };
  },
  members: {
    delete: async ({ memberIds }: { memberIds: string[] }) =>
      written(`remove ${memberIds.join(",")} from ${listId}`, {
        ...movedToTrash(memberIds.length, "Grails"),
        trashed: 0,
      }),
    get: async ({ query }: { query: { limit: number; offset: number } }) => {
      server.fetches.push(listId);
      const items = (server.members[listId] ?? []).map((id) => ({ id }));
      if (server.holdFetches) {
        await new Promise<void>((resolve) => {
          server.heldFetches.push(resolve);
        });
      }
      return {
        data: { items, totalCount: items.length, limit: query.limit, offset: query.offset },
        error: null,
      };
    },
    order: {
      patch: async (intent: PositionOrderInput) => {
        await new Promise<void>((resolve) => {
          server.heldSaves.push(resolve);
        });
        if (server.failSaves) return { data: null, error: { status: 500, value: "save failed" } };
        applyMemberMove(listId, intent);
        return { data: null, error: null };
      },
    },
  },
});

const fakeApp = {
  api: {
    lists: Object.assign(listEndpoint, {
      post: async (input: { title: string }) => written(`create ${input.title}`, { id: "l9" }),
      delete: async ({ listIds }: { listIds: string[] }) =>
        written(`delete ${listIds.join(",")}`, movedToTrash(listIds.length)),
      targets: {
        options: {
          post: async () => {
            server.fetches.push("options");
            return { data: { lists: [] }, error: null };
          },
        },
        put: async ({ listIds }: { listIds: string[] }) =>
          written(`add to ${listIds.join(",")}`, {
            addedCount: server.addedCount ?? listIds.length,
          }),
        delete: async ({ listId }: { listId: string }) =>
          written(`remove target from ${listId}`, { removedCount: 1 }),
      },
      get: async ({ query }: { query: { limit: number; offset: number } }) => {
        server.listRequests += 1;
        server.fetches.push("overview");
        const items = server.lists.map((list) => ({ ...list }));
        return {
          data: { items, totalCount: items.length, limit: query.limit, offset: query.offset },
          error: null,
        };
      },
      order: {
        patch: async (intent: PositionOrderInput) => {
          await new Promise<void>((resolve) => {
            server.heldOrderPatch.push(resolve);
          });
          applyMove(intent);
          return { data: null, error: null };
        },
      },
    }),
  },
};

const getErrorMessage = (_error: { readonly status: number }, fallback: string) => fallback;
await mock.module("@/lib/treaty-client", () => ({
  app: fakeApp,
  getErrorMessage,
  getUserErrorMessage: getErrorMessage,
}));
const ItemRefresh = await mockItemRefresh();
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useNavigate: () => async () => {},
}));

const {
  useAddTargetsToListsMutation,
  useListMembersQuery,
  useListMutations,
  useListOptionsForTargetsQuery,
  useListQuery,
  useListsQuery,
  useMoveListMembersMutation,
  useMoveListsMutation,
  useRemoveListMembersMutation,
  useRemoveTargetsFromListMutation,
} = await import("./use-lists");
const { toast } = await import("@/components/ui/toast");
const toastAdd = spyOn(toast, "add");

const moves = new Map<string, (intent: PositionOrderInput) => Promise<void>>();

afterEach(() => {
  server.lists = [...LISTS];
  server.listRequests = 0;
  server.heldOrderPatch.length = 0;
  server.members = {};
  server.fetches.length = 0;
  server.heldSaves.length = 0;
  server.failSaves = false;
  server.holdFetches = false;
  server.heldFetches.length = 0;
  server.writes.length = 0;
  server.failWrites = false;
  server.addedCount = undefined;
  toastAdd.mockClear();
  moves.clear();
  currentActions = undefined;
});

describe("lists reorder", () => {
  test("an Item Refresh that finishes while a move is saving shows the saved order once the move saves", async () => {
    let move: (intent: PositionOrderInput) => Promise<void> = async () => {};
    function ListsOverview() {
      const { data } = useListsQuery();
      const mutation = useMoveListsMutation();
      const moveOrder = mutation.move;
      useEffect(() => {
        move = async (intent) => {
          await moveOrder(intent);
        };
      }, [moveOrder]);
      const titles = data?.pages.flatMap((page) => page.items.map((list) => list.title)) ?? [];
      return (
        <ul aria-label="lists">
          {titles.map((title) => (
            <li key={title}>{title}</li>
          ))}
        </ul>
      );
    }
    const shownLists = () =>
      [...(screen.queryByRole("list", { name: "lists" })?.querySelectorAll("li") ?? [])].map(
        (li) => li.textContent,
      );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ItemRefresh />
        <ListsOverview />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(shownLists()).toEqual(["Grails", "Preorders", "Shelf"]));

    const shelfFirst: PositionOrderInput = {
      movedIds: ["l3"],
      anchorId: "l1",
      placement: "before",
    };
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = move(shelfFirst);
    });
    await waitFor(() => expect(server.heldOrderPatch).toHaveLength(1));
    const requestsBeforeRefresh = server.listRequests;
    await act(async () => finishRefresh());
    await waitFor(() => expect(server.listRequests).toBeGreaterThan(requestsBeforeRefresh));
    await act(async () => {
      server.heldOrderPatch[0]?.();
      await saving;
    });

    await waitFor(() => expect(shownLists()).toEqual(["Shelf", "Grails", "Preorders"]));
  });
});

function Members({ listId }: { listId: string }) {
  const { data } = useListMembersQuery(listId);
  const mutation = useMoveListMembersMutation(listId);
  const moveOrder = mutation.move;
  useEffect(() => {
    moves.set(listId, async (intent) => {
      await moveOrder(intent);
    });
  }, [listId, moveOrder]);
  const ids = data?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? [];
  return (
    <ul aria-label={`members of ${listId}`}>
      {ids.map((id) => (
        <li key={id}>{id}</li>
      ))}
    </ul>
  );
}

function ListTitle({ listId }: { listId: string }) {
  const { data } = useListQuery(listId);
  return <p aria-label={`title of ${listId}`}>{data?.title}</p>;
}

const shownIn = (listId: string) =>
  [
    ...(screen.queryByRole("list", { name: `members of ${listId}` })?.querySelectorAll("li") ?? []),
  ].map((li) => li.textContent);

const fetchesOf = (listId: string) => server.fetches.filter((id) => id === listId).length;

function renderScreen(ui: (listId: string) => React.ReactNode, listId: string) {
  const queryClient = new QueryClient();
  const view = render(<QueryClientProvider client={queryClient}>{ui(listId)}</QueryClientProvider>);
  const show = (nextListId: string) =>
    view.rerender(<QueryClientProvider client={queryClient}>{ui(nextListId)}</QueryClientProvider>);
  const settled = () => waitFor(() => expect(queryClient.isFetching()).toBe(0));
  return { show, settled };
}

const renderMembers = (listId: string) => renderScreen((id) => <Members listId={id} />, listId);

function startMove(listId: string, intent: PositionOrderInput) {
  let saving: Promise<void> = Promise.resolve();
  act(() => {
    saving = (moves.get(listId)?.(intent) ?? Promise.resolve()).catch(() => {});
  });
  return saving;
}

async function saveNextMove(listId: string, intent: PositionOrderInput) {
  const saving = startMove(listId, intent);
  await waitFor(() => expect(server.heldSaves.length).toBeGreaterThan(0));
  await act(async () => {
    server.heldSaves.shift()?.();
    await saving;
  });
}

const cFirst: PositionOrderInput = { movedIds: ["c"], anchorId: "a", placement: "before" };
const aLast: PositionOrderInput = { movedIds: ["a"], anchorId: "b", placement: "after" };
const bFirst: PositionOrderInput = { movedIds: ["b"], anchorId: "a", placement: "before" };
describe("position order saves", () => {
  test("a list opened while another list's move is saving still refetches after its own moves", async () => {
    server.members = { first: ["a", "b", "c"], second: ["x", "y"] };
    const { show } = renderMembers("first");
    await waitFor(() => expect(shownIn("first")).toEqual(["a", "b", "c"]));

    const firstSaving = startMove("first", cFirst);
    await waitFor(() => expect(server.heldSaves).toHaveLength(1));
    show("second");
    await waitFor(() => expect(shownIn("second")).toEqual(["x", "y"]));
    await act(async () => {
      server.heldSaves.shift()?.();
      await firstSaving;
    });

    show("first");
    await waitFor(() => expect(shownIn("first")).toEqual(["c", "a", "b"]));
    const fetchesBeforeMove = fetchesOf("first");
    await saveNextMove("first", aLast);

    await waitFor(() => expect(fetchesOf("first")).toBe(fetchesBeforeMove + 1));
    expect(shownIn("first")).toEqual(["c", "b", "a"]);
  });

  test("a move on one list refetches that list while another list's move is still saving", async () => {
    server.members = { first: ["a", "b", "c"], second: ["x", "y", "z"] };
    const { settled } = renderScreen(
      () => (
        <>
          <Members listId="first" />
          <Members listId="second" />
        </>
      ),
      "",
    );
    await waitFor(() => expect(shownIn("first")).toEqual(["a", "b", "c"]));
    await waitFor(() => expect(shownIn("second")).toEqual(["x", "y", "z"]));

    const firstSaving = startMove("first", cFirst);
    await waitFor(() => expect(server.heldSaves).toHaveLength(1));
    const fetchesBeforeSecondMove = fetchesOf("second");
    const secondSaving = startMove("second", {
      movedIds: ["z"],
      anchorId: "x",
      placement: "before",
    });
    await waitFor(() => expect(server.heldSaves).toHaveLength(2));
    await act(async () => {
      server.heldSaves[1]?.();
      await secondSaving;
    });
    await settled();
    const secondRefetches = fetchesOf("second") - fetchesBeforeSecondMove;
    await act(async () => {
      server.heldSaves[0]?.();
      await firstSaving;
    });

    expect(secondRefetches).toBe(1);
    expect(shownIn("second")).toEqual(["z", "x", "y"]);
  });

  test("a saved move refetches only its own list", async () => {
    server.members = { first: ["a", "b", "c"], second: ["x", "y"] };
    const { settled } = renderScreen(
      () => (
        <>
          <Members listId="first" />
          <ListTitle listId="first" />
          <Members listId="second" />
        </>
      ),
      "",
    );
    await waitFor(() => expect(shownIn("first")).toEqual(["a", "b", "c"]));
    await waitFor(() => expect(shownIn("second")).toEqual(["x", "y"]));
    await waitFor(() => expect(screen.getByLabelText("title of first").textContent).toBe("first"));
    await settled();
    const fetchesBeforeMove = server.fetches.length;

    await saveNextMove("first", cFirst);
    await waitFor(() => expect(shownIn("first")).toEqual(["c", "a", "b"]));
    await settled();

    expect(server.fetches.slice(fetchesBeforeMove)).toEqual(["first"]);
  });

  test("a failed save shows the order it restored while the list refetches, then refetches once", async () => {
    server.members = { first: ["a", "b", "c"] };
    const { settled } = renderMembers("first");
    await waitFor(() => expect(shownIn("first")).toEqual(["a", "b", "c"]));
    await settled();

    server.failSaves = true;
    server.holdFetches = true;
    const fetchesBeforeFailure = fetchesOf("first");
    const failing = startMove("first", cFirst);
    await waitFor(() => expect(shownIn("first")).toEqual(["c", "a", "b"]));
    act(() => {
      server.heldSaves.shift()?.();
    });
    await waitFor(() => expect(server.heldFetches).toHaveLength(1));
    const whileRefetching = shownIn("first");
    server.holdFetches = false;
    server.failSaves = false;
    await act(async () => {
      for (const release of server.heldFetches) release();
      await failing;
    });
    await settled();
    const fetchesFromFailure = fetchesOf("first") - fetchesBeforeFailure;

    await saveNextMove("first", cFirst);
    await waitFor(() => expect(fetchesOf("first")).toBe(fetchesBeforeFailure + 2));

    expect({ whileRefetching, fetchesFromFailure }).toEqual({
      whileRefetching: ["a", "b", "c"],
      fetchesFromFailure: 1,
    });
    expect(shownIn("first")).toEqual(["c", "a", "b"]);
  });

  test("a save that fails while another save is pending does not hide the order that saved", async () => {
    server.members = { first: ["a", "b", "c"] };
    renderMembers("first");
    await waitFor(() => expect(shownIn("first")).toEqual(["a", "b", "c"]));

    const failing = startMove("first", cFirst);
    const saving = startMove("first", bFirst);
    await waitFor(() => expect(server.heldSaves).toHaveLength(2));
    server.holdFetches = true;
    server.failSaves = true;
    act(() => {
      server.heldSaves[0]?.();
    });
    await waitFor(() => expect(shownIn("first")).toEqual(["b", "a", "c"]));
    server.failSaves = false;
    await act(async () => {
      server.heldSaves[1]?.();
      await saving;
    });
    server.holdFetches = false;
    await act(async () => {
      for (const release of server.heldFetches) release();
      await failing;
    });

    await waitFor(() => expect(shownIn("first")).toEqual(["b", "a", "c"]));
  });
});

const TARGETS = [{ type: "item", id: "i1" }] as const;

function useListActions() {
  useListsQuery();
  useListQuery("l1");
  useListMembersQuery("l1");
  useListOptionsForTargetsQuery([...TARGETS], true);
  return {
    lists: useListMutations(),
    quietLists: useListMutations({ showCreateErrorToast: false }),
    add: useAddTargetsToListsMutation(),
    removeTarget: useRemoveTargetsFromListMutation([...TARGETS]),
    removeMembers: useRemoveListMembersMutation("l1"),
  };
}

type ListActions = ReturnType<typeof useListActions>;

type WriteResult = {
  readonly outcome: "ok" | "error";
  readonly writes: readonly string[];
  readonly toasts: readonly string[];
  readonly refetchedBeforeResolve: readonly string[];
  readonly refetched: readonly string[];
};

let currentActions: ListActions | undefined;

function ListScreens() {
  const actions = useListActions();
  useEffect(() => {
    currentActions = actions;
  });
  return null;
}

async function writeToLists(write: (actions: ListActions) => Saving): Promise<WriteResult> {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <ListScreens />
    </QueryClientProvider>,
  );
  const settled = () => waitFor(() => expect(queryClient.isFetching()).toBe(0));
  await waitFor(() => expect(server.fetches.length).toBeGreaterThanOrEqual(4));
  await settled();
  server.fetches.length = 0;
  toastAdd.mockClear();
  let outcome: WriteResult["outcome"] = "ok";
  await act(async () => {
    const actions = currentActions;
    if (!actions) throw new Error("the list screens did not render");
    const saved = await write(actions);
    outcome = saved.status;
  });
  const refetchedBeforeResolve = [...server.fetches].toSorted();
  await settled();
  return {
    outcome,
    writes: [...server.writes],
    toasts: toastAdd.mock.calls.map(([options]) =>
      [
        options.type,
        options.title,
        options.data?.primaryAction ? "Undo" : options.actionProps?.children,
      ]
        .filter(Boolean)
        .join(": "),
    ),
    refetchedBeforeResolve,
    refetched: [...server.fetches].toSorted(),
  };
}

const LIST_WRITES: readonly {
  readonly name: string;
  readonly run: (actions: ListActions) => Saving;
  readonly saved: WriteResult;
  readonly failed: WriteResult;
}[] = [
  {
    name: "create a List",
    run: ({ lists }) => lists.createList({ title: "Shelf", description: "" }),
    saved: {
      outcome: "ok",
      writes: ["create Shelf"],
      toasts: ["success: List created: View"],
      refetchedBeforeResolve: ["options", "overview"],
      refetched: ["options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["create Shelf"],
      toasts: ["error: Couldn't create List"],
      refetchedBeforeResolve: [],
      refetched: [],
    },
  },
  {
    name: "create a List from the add dialog",
    run: ({ quietLists }) => quietLists.createList({ title: "Shelf", description: "" }),
    saved: {
      outcome: "ok",
      writes: ["create Shelf"],
      toasts: ["success: List created: View"],
      refetchedBeforeResolve: ["options", "overview"],
      refetched: ["options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["create Shelf"],
      toasts: [],
      refetchedBeforeResolve: [],
      refetched: [],
    },
  },
  {
    name: "update a List",
    run: ({ lists }) => lists.updateList({ listId: "l1", title: "Grails 2", description: "" }),
    saved: {
      outcome: "ok",
      writes: ["update l1"],
      toasts: ["success: List updated"],
      refetchedBeforeResolve: ["l1 detail", "options", "overview"],
      refetched: ["l1 detail", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["update l1"],
      toasts: ["error: Couldn't update List"],
      refetchedBeforeResolve: [],
      refetched: [],
    },
  },
  {
    name: "delete a List",
    run: ({ lists }) => lists.deleteList("l1"),
    saved: {
      outcome: "ok",
      writes: ["delete l1"],
      toasts: ["trash: Moved to Trash: Undo"],
      refetchedBeforeResolve: ["options", "overview"],
      refetched: ["l1", "l1 detail", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["delete l1"],
      toasts: ["error: Couldn't delete List"],
      refetchedBeforeResolve: ["overview"],
      refetched: ["overview"],
    },
  },
  {
    name: "delete two Lists",
    run: ({ lists }) => lists.deleteLists(new Set(["l1", "l2"])),
    saved: {
      outcome: "ok",
      writes: ["delete l1,l2"],
      toasts: ["trash: Moved to Trash: Undo"],
      refetchedBeforeResolve: ["options", "overview"],
      refetched: ["l1", "l1 detail", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["delete l1,l2"],
      toasts: ["error: Couldn't delete Lists"],
      refetchedBeforeResolve: ["overview"],
      refetched: ["overview"],
    },
  },
  {
    name: "add an Item to two Lists",
    run: ({ add }) => add.run({ targets: [...TARGETS], listIds: ["l1", "l2"] }),
    saved: {
      outcome: "ok",
      writes: ["add to l1,l2"],
      toasts: ["success: Added to 2 Lists"],
      refetchedBeforeResolve: ["l1", "options", "overview"],
      refetched: ["l1", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["add to l1,l2"],
      toasts: [],
      refetchedBeforeResolve: [],
      refetched: [],
    },
  },
  {
    name: "remove an Item from a List",
    run: ({ removeTarget }) => removeTarget.run("l1"),
    saved: {
      outcome: "ok",
      writes: ["remove target from l1"],
      toasts: [],
      refetchedBeforeResolve: ["l1", "options", "overview"],
      refetched: ["l1", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["remove target from l1"],
      toasts: [],
      refetchedBeforeResolve: [],
      refetched: [],
    },
  },
  {
    name: "remove members from a List",
    run: ({ removeMembers }) => removeMembers.run(["m1", "m2"]),
    saved: {
      outcome: "ok",
      writes: ["remove m1,m2 from l1"],
      toasts: ["success: 2 removed from List: Undo"],
      refetchedBeforeResolve: ["l1", "options", "overview"],
      refetched: ["l1", "options", "overview"],
    },
    failed: {
      outcome: "error",
      writes: ["remove m1,m2 from l1"],
      toasts: ["error: Couldn't remove from List"],
      refetchedBeforeResolve: ["l1"],
      refetched: ["l1"],
    },
  },
];

describe("list writes", () => {
  for (const { name, run, saved, failed } of LIST_WRITES) {
    test(`${name}: what the write shows and refetches`, async () => {
      expect(await writeToLists(run)).toEqual(saved);
    });

    test(`${name}: what a failed write shows and refetches`, async () => {
      server.failWrites = true;
      expect(await writeToLists(run)).toEqual(failed);
    });
  }
});

test.each([
  ["some are", ["l1", "l2"], 1, "success", "Now in 2 Lists", "1 added, 1 already there"],
  ["all are", ["l1", "l2"], 0, "info", "Already in those Lists", undefined],
  ["all are", ["l1"], 0, "info", "Already in that List", undefined],
])(
  "an add to Lists when %s already in %p says so",
  async (_which, listIds, addedCount, type, title, description) => {
    server.addedCount = addedCount;
    await writeToLists(({ add }) => add.run({ targets: [...TARGETS], listIds }));
    expect(toastAdd.mock.calls.map(([options]) => options)).toEqual([
      expect.objectContaining({ type, title, ...(description && { description }) }),
    ]);
    expect(toastAdd.mock.calls[0]?.[0].description).toBe(description);
  },
);

const TWO_TARGETS = [...TARGETS, { type: "item", id: "i2" }] as const;

test.each([
  ["one Item to one List", 1, ["l1"], "Added to List"],
  ["three Items to one List", 3, ["l1"], "Added 3 to List"],
  ["three Items to two Lists", 3, ["l1", "l2"], "Added 3 to 2 Lists"],
])("an add of %s says so", async (_what, count, listIds, title) => {
  server.addedCount = count * listIds.length;
  const targets = Array.from({ length: count }, (_, index) => ({
    type: "item" as const,
    id: `i${index}`,
  }));
  await writeToLists(({ add }) => add.run({ targets, listIds }));
  expect(toastAdd.mock.calls.map(([options]) => options.title)).toEqual([title]);
});

test("an add to one List that had some of them says how many", async () => {
  server.addedCount = 1;
  await writeToLists(({ add }) => add.run({ targets: [...TWO_TARGETS], listIds: ["l1"] }));
  expect(toastAdd.mock.calls.map(([options]) => options)).toMatchObject([
    { title: "Now in List", description: "1 added, 1 already there" },
  ]);
});

test.each([
  ["one List", TARGETS, ["l1"], 1, "View"],
  ["one List that had some of them", TWO_TARGETS, ["l1"], 1, "View"],
  ["one List that had them all", TARGETS, ["l1"], 0, undefined],
  ["several Lists", TARGETS, ["l1", "l2"], 2, undefined],
  ["several Lists that had some of them", TARGETS, ["l1", "l2"], 1, undefined],
])("an add to %s offers the button %p", async (_lists, targets, listIds, addedCount, button) => {
  server.addedCount = addedCount;
  await writeToLists(({ add }) => add.run({ targets: [...targets], listIds }));
  expect(toastAdd.mock.calls.map(([options]) => options.actionProps?.children)).toEqual([button]);
});
