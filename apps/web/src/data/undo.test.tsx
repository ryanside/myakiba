import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { Result } from "better-result";
import { useState } from "react";
import type { Deleted, TrashReason } from "@myakiba/contracts/trash/schema";
import { parseJson } from "@myakiba/utils/parse-json";
import { z } from "zod";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { SelectCell } from "@/components/cells/select-cell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast, Toaster } from "@/components/ui/toast";
import { useResourceMutation } from "@/data/client";
import { deleteListsCommand, removeListMembersCommand } from "@/data/resources/lists";
import { deleteOrderItemsCommand } from "@/data/resources/orders";
import { useCollectionMutations } from "@/hooks/use-collection";
import { useOrdersMutations } from "@/hooks/use-orders";
import { useClearServerData } from "@/data/resources/session";
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { stubFetch } from "../../test/app-route";
import { ALL_BACK } from "../../test/deleted";

type Answer = Response | Promise<Response>;
const server = {
  writes: [] as string[],
  onDelete: (_id: string): Answer => new Response(null, { status: 500 }),
  onRestore: (_batchId: string): Answer => Response.json(ALL_BACK),
};

const deleted = (id: string, rest: Partial<Deleted> = {}) =>
  Response.json({ batchId: `batch-${id}`, count: 1, trashed: 1, title: id, ...rest });

const bodySchema = z.object({
  batchId: z.string().optional(),
  listIds: z.array(z.string()).optional(),
  memberIds: z.array(z.string()).optional(),
  collectionIds: z.array(z.string()).optional(),
  orderIds: z.array(z.string()).optional(),
  ids: z.array(z.string()).optional(),
});

beforeEach(() => {
  server.writes = [];
  server.onDelete = (id) => deleted(id);
  server.onRestore = () => Response.json(ALL_BACK);
  stubFetch(async (request) => {
    if (request.method === "GET") return Response.json({ items: [], totalCount: 0 });
    const body = parseJson(bodySchema, await request.text()).unwrap();
    if (body.batchId !== undefined) {
      server.writes.push(`restore ${body.batchId}`);
      return server.onRestore(body.batchId);
    }
    const id = Object.values(body).flat().join(",");
    server.writes.push(`delete ${id}`);
    return server.onDelete(id);
  });
});

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
});

function Screen() {
  useUndoKeys();
  const lists = useResourceMutation(deleteListsCommand);
  const members = useResourceMutation(removeListMembersCommand);
  const orderItems = useResourceMutation(deleteOrderItemsCommand);
  const clearServerData = useClearServerData();
  const [dialogOpen, setDialogOpen] = useState(false);
  const changeAccount = () => {
    forgetDeletions();
    toast.close();
    clearServerData();
  };
  return (
    <>
      <Button onClick={changeAccount}>Change account</Button>
      {["Miku", "Rin", "Len"].map((id) => (
        <Button key={id} onClick={() => lists.run([id])}>
          Delete {id}
        </Button>
      ))}
      <Button onClick={() => members.run({ listId: "list-1", memberIds: ["m-1"] })}>
        Remove member
      </Button>
      <Button onClick={() => orderItems.run({ collectionIds: new Set(["c-1", "c-2"]) })}>
        Delete order items
      </Button>
      <input aria-label="Notes" />
      <input aria-label="Shop" role="combobox" aria-expanded="false" aria-controls="shops" />
      <SelectCell
        label="Status"
        value="Ordered"
        options={["Ordered", "Owned"]}
        onSubmit={async () => Result.ok()}
      />
      <PopoverDatePickerCell value="2026-03-04" onSubmit={async () => Result.ok()} />
      <Button onClick={() => setDialogOpen(true)}>Edit</Button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogTitle>Edit</DialogTitle>
        </DialogContent>
      </Dialog>
    </>
  );
}

async function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const root = createRootRoute({
    component: () => (
      <Toaster>
        <main tabIndex={-1}>
          <Screen />
        </main>
      </Toaster>
    ),
  });
  const page = (path: string) => createRoute({ getParentRoute: () => root, path });
  const router = createRouter({
    routeTree: root.addChildren(["/lists", "/trash"].map(page)),
    history: createMemoryHistory({ initialEntries: ["/lists"] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ delay: null });
  return {
    user,
    currentPage: () => router.state.location.pathname,
    changeAccount: () => fireEvent.click(screen.getByRole("button", { name: "Change account" })),
    remove: (id: string) => user.click(screen.getByRole("button", { name: `Delete ${id}` })),
    undoKey: () => user.keyboard("{Meta>}z{/Meta}"),
  };
}

const wrote = (...writes: string[]) => waitFor(() => expect(server.writes).toEqual(writes));

async function toastSaying(title: string, description?: string): Promise<HTMLElement> {
  return waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>("[data-slot='toast']")].find(
      (box) =>
        box.querySelector("[data-slot='toast-title']")?.textContent === title &&
        box.querySelector("[data-slot='toast-description']")?.textContent === description,
    );
    if (!found) {
      const shown = [...document.querySelectorAll("[data-slot='toast']")];
      throw new Error(
        `no toast says "${title}" and "${description}", but ${shown.map((box) => box.textContent).join(" | ")}`,
      );
    }
    return found;
  });
}

const actionsOf = (shown: HTMLElement) =>
  [...shown.querySelectorAll("a, button:not([data-slot='toast-close'])")].map(
    ({ textContent }) => textContent,
  );

const settled = () => act(() => Bun.sleep(50));

function heldAnswer() {
  const { promise, resolve } = Promise.withResolvers<Response>();
  return { promise, send: (response: Response) => act(async () => resolve(response)) };
}

test("a delete says where the record went, and the toast's button brings that one back", async () => {
  const { user, remove } = await renderScreen();
  await remove("Miku");
  const miku = await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");

  await user.click(within(miku).getByRole("button", { name: "Undo" }));

  await toastSaying("Restored", "Miku");
  await wrote("delete Miku", "delete Rin", "restore batch-Miku");
});

test("the keys undo the newest delete, then the one before, and each only once", async () => {
  const { remove, undoKey } = await renderScreen();
  for (const id of ["Miku", "Rin", "Len"]) {
    await remove(id);
    await toastSaying("Moved to Trash", id);
  }

  await undoKey();
  await undoKey();
  await undoKey();
  await undoKey();

  await wrote(
    "delete Miku",
    "delete Rin",
    "delete Len",
    "restore batch-Len",
    "restore batch-Rin",
    "restore batch-Miku",
  );
});

test("Ctrl+Z works too, and Shift+Cmd+Z undoes nothing", async () => {
  const { user, remove } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  await user.keyboard("{Shift>}{Meta>}z{/Meta}{/Shift}");
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);

  await user.keyboard("{Control>}z{/Control}");
  await wrote("delete Miku", "restore batch-Miku");
});

test.each([
  ["Russian", "я"],
  ["Greek", "ζ"],
  ["Hebrew", "ז"],
])("the Z key undoes on a %s keyboard, where it types %s", async (_layout, key) => {
  const { remove } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  fireEvent.keyDown(document.body, { key, code: "KeyZ", ctrlKey: true });
  await wrote("delete Miku", "restore batch-Miku");
});

test.each([
  ["German", "y"],
  ["Dvorak", ";"],
])("the key in Z's place on a %s keyboard types %s and undoes nothing", async (_layout, key) => {
  const { remove } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  fireEvent.keyDown(document.body, { key, code: "KeyZ", ctrlKey: true });
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);
});

test("a delete the button undid is not undone again by the keys", async () => {
  const { user, remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  const rin = await toastSaying("Moved to Trash", "Rin");

  await user.click(within(rin).getByRole("button", { name: "Undo" }));
  await undoKey();

  await wrote("delete Miku", "delete Rin", "restore batch-Rin", "restore batch-Miku");
});

test("the keys undo a delete the server has not answered yet, not an older one", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const answer = heldAnswer();
  server.onDelete = () => answer.promise;
  await remove("Rin");

  await undoKey();
  await settled();
  expect(server.writes).toEqual(["delete Miku", "delete Rin"]);

  await answer.send(deleted("Rin"));
  await toastSaying("Restored", "Rin");
  expect(server.writes).toEqual(["delete Miku", "delete Rin", "restore batch-Rin"]);
});

test("the keys pressed during a delete that then fails restore nothing older", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const answer = heldAnswer();
  server.onDelete = () => answer.promise;
  await remove("Rin");
  await undoKey();

  await answer.send(new Response("Failed", { status: 500 }));
  await screen.findByText("Couldn't delete List");
  await settled();
  expect(server.writes).toEqual(["delete Miku", "delete Rin"]);

  await undoKey();
  await wrote("delete Miku", "delete Rin", "restore batch-Miku");
});

test("the keys stay the browser's in a text field and in an open dialog", async () => {
  const { user, remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  await user.click(screen.getByRole("textbox", { name: "Notes" }));
  await undoKey();
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByRole("heading", { name: "Edit" });
  await undoKey();
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);

  await user.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => {
    if (document.querySelector("[data-slot='dialog-content']")) throw new Error("still open");
  });
  await undoKey();
  await wrote("delete Miku", "restore batch-Miku");
});

test("the keys undo while focus rests on a closed dropdown", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  act(() => screen.getByRole("combobox", { name: "Status" }).focus());
  await undoKey();
  await wrote("delete Miku", "restore batch-Miku");
});

test("the keys stay the browser's in a text field whose suggestions are closed", async () => {
  const { user, remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  await user.click(screen.getByRole("combobox", { name: "Shop" }));
  await undoKey();
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);
});

test("the keys stay the browser's in an open cell editor", async () => {
  const { user, remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  for (const [cell, editor] of [
    [screen.getByRole("combobox", { name: "Status" }), "listbox"],
    [screen.getByRole("button", { name: "03/04/2026" }), "dialog"],
  ] as const) {
    await user.click(cell);
    await waitFor(() => {
      const open = document.querySelector(`[role='${editor}']:not([data-slot='toast'])`);
      if (!open?.contains(document.activeElement)) throw new Error(`the ${editor} has no focus`);
    });
    await undoKey();
    await settled();
    expect(server.writes).toEqual(["delete Miku"]);
    await user.keyboard("{Escape}");
  }
});

test("an Undo that got no answer can be tried again", async () => {
  const { user, remove } = await renderScreen();
  await remove("Miku");
  const offered = await toastSaying("Moved to Trash", "Miku");
  server.onRestore = () => new Response(null, { status: 500 });
  await user.click(within(offered).getByRole("button", { name: "Undo" }));
  const failed = await toastSaying("Couldn't restore");

  server.onRestore = () => Response.json(ALL_BACK);
  await user.click(within(failed).getByRole("button", { name: "Try again" }));

  await toastSaying("Restored", "Miku");
});

test("an Undo the server refuses says why and lets the keys reach the delete before it", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");
  const reason = "Restore its Order first";
  server.onRestore = (batchId) =>
    batchId === "batch-Rin" ? new Response(reason, { status: 409 }) : Response.json(ALL_BACK);

  await undoKey();
  const refused = await toastSaying("Couldn't restore", reason);
  expect(actionsOf(refused)).toEqual(["View Trash"]);
  await undoKey();
  await toastSaying("Restored", "Miku");

  server.onRestore = () => Response.json(ALL_BACK);
  await undoKey();
  await toastSaying("Restored", "Rin");
});

test("an Undo over the hourly limit offers no button, and the keys still undo it", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  server.onRestore = () => new Response("Rate limit exceeded", { status: 429 });
  await undoKey();
  const limited = await toastSaying("Couldn't restore", "Hourly limit reached. Try again later.");
  expect(actionsOf(limited)).toEqual([]);

  server.onRestore = () => Response.json(ALL_BACK);
  await undoKey();
  await toastSaying("Restored", "Miku");
  expect(server.writes).toEqual(["delete Miku", "restore batch-Miku", "restore batch-Miku"]);
});

test("over the hourly limit, a removal that the Trash page hides can still be tried again", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("items", { trashed: 0, title: "Miku" });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from Order", "Miku");
  server.onRestore = () => new Response("Rate limit exceeded", { status: 429 });
  await undoKey();
  const limited = await toastSaying("Couldn't restore", "Hourly limit reached. Try again later.");

  server.onRestore = () => Response.json(ALL_BACK);
  await user.click(within(limited).getByRole("button", { name: "Try again" }));

  await toastSaying("Back in Order", "Miku");
});

test("a refused Undo of a removal that the Trash page hides offers another try, not Trash", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("items", { trashed: 0, title: "Miku" });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from Order", "Miku");
  const reason = "Restore its Order first";
  server.onRestore = () => new Response(reason, { status: 409 });

  await undoKey();

  expect(actionsOf(await toastSaying("Couldn't restore", reason))).toEqual(["Try again"]);
});

test("View Trash opens the Trash page, and then is gone, as the page is already open", async () => {
  const { user, remove, undoKey, currentPage } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  server.onRestore = () => new Response("Restore its List first", { status: 409 });
  await undoKey();
  const refused = await toastSaying("Couldn't restore", "Restore its List first");

  await user.click(within(refused).getByRole("link", { name: "View Trash" }));

  await waitFor(() => expect(currentPage()).toBe("/trash"));
  await waitFor(() => expect(actionsOf(refused)).toEqual([]));
  expect(document.activeElement).toBe(screen.getByRole("main"));
});

test("an Undo of something no longer in Trash says so and is not offered again", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  server.onRestore = () => new Response("This is no longer in Trash", { status: 404 });

  await undoKey();
  const failed = await toastSaying("Couldn't restore", "This is no longer in Trash");
  expect(within(failed).queryByRole("button", { name: "Try again" })).toBeNull();
  await undoKey();
  await settled();
  expect(server.writes).toEqual(["delete Miku", "restore batch-Miku"]);
});

test("an Undo that brought back only part names the delete, what stayed and why", async () => {
  const { remove, undoKey } = await renderScreen();
  server.onDelete = (id) => deleted(id, { count: 3, trashed: 3, title: null });
  await remove("Miku");
  await toastSaying("Moved to Trash", "3 Lists");
  server.onRestore = () =>
    Response.json({
      ...ALL_BACK,
      restored: 2,
      left: [{ id: "t-1", title: "Rin", reason: "orderGone" }],
      skipped: { ...ALL_BACK.skipped, itemsInAnotherOrder: 1, listPlaces: 2 },
    });

  await undoKey();

  const partial = await toastSaying(
    "Not fully restored",
    "2 Lists restored, 1 in Trash.\n1 item stayed in another Order, 2 List places not restored.",
  );
  expect(actionsOf(partial)).toEqual(["View Trash"]);
});

const leftFor = (reason: TrashReason, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${reason}-${index}`,
    title: `${reason} ${index}`,
    reason,
  }));

test("an Undo that left several records counts them, and each way the rest came back changed", async () => {
  const { remove, undoKey } = await renderScreen();
  server.onDelete = (id) => deleted(id, { count: 20, trashed: 20, title: null });
  await remove("Miku");
  await toastSaying("Moved to Trash", "20 Lists");
  server.onRestore = () =>
    Response.json({
      ...ALL_BACK,
      restored: 7,
      left: [...leftFor("unreadable", 2), ...leftFor("orderGone", 3), ...leftFor("listGone", 8)],
      skipped: {
        itemsInAnotherOrder: 2,
        itemsGone: 1,
        ordersGone: 1,
        releasesGone: 1,
        listPlaces: 1,
      },
    });

  await undoKey();

  await toastSaying(
    "Not fully restored",
    [
      "7 Lists restored, 13 in Trash.",
      "2 items stayed in another Order, 1 deleted since, 1 without Order, 1 without release, 1 List place not restored.",
    ].join("\n"),
  );
});

test("an Undo that brought every record back offers no Trash, where none is left", async () => {
  const { remove, undoKey } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const skipped = { ...ALL_BACK.skipped, itemsGone: 2, ordersGone: 2, releasesGone: 2 };
  server.onRestore = () => Response.json({ ...ALL_BACK, skipped });

  await undoKey();

  const partial = await toastSaying(
    "Not fully restored",
    "Miku.\n2 items deleted since, 2 without Order, 2 without release.",
  );
  expect(actionsOf(partial)).toEqual([]);
});

test("an Undo never says an item is back in its order when it stayed in another", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("items", { trashed: 0, title: "Miku" });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from Order", "Miku");
  server.onRestore = () =>
    Response.json({ ...ALL_BACK, skipped: { ...ALL_BACK.skipped, itemsInAnotherOrder: 1 } });

  await undoKey();

  await toastSaying("Not fully restored", "Miku.\n1 item stayed in another Order.");
});

test("an Undo that left many rows never says they are in Trash, which hides some", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("items", { count: 6, trashed: 0, title: null });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from Order", "6 items");
  server.onRestore = () => Response.json({ ...ALL_BACK, left: leftFor("recordGone", 5) });

  await undoKey();

  const partial = await toastSaying("Not fully restored", "1 item restored, 5 not restored.");
  expect(actionsOf(partial)).toEqual([]);
});

test("an Undo that left List Members says they weren't restored, never that they are in Trash", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("members", { count: 3, trashed: 0, title: null });
  await user.click(screen.getByRole("button", { name: "Remove member" }));
  const removed = await screen.findByText("3 removed from List");
  const box = removed.closest("[data-slot='toast']");
  expect(box?.querySelector("[data-slot='toast-description']")).toBeNull();
  server.onRestore = () => Response.json({ ...ALL_BACK, left: leftFor("itemGone", 2) });

  await undoKey();

  const partial = await toastSaying("Not fully restored", "2 not restored.");
  expect(actionsOf(partial)).toEqual([]);
});

const DELETE_LIST = "Delete Miku";
const REMOVE_MEMBER = "Remove member";
const DELETE_ITEMS = "Delete order items";

test.each<[string, Partial<Deleted>, readonly [string, string], readonly [string, string]]>([
  [
    DELETE_LIST,
    { count: 3, trashed: 3, title: null },
    ["Moved to Trash", "3 Lists"],
    ["Restored", "3 Lists"],
  ],
  [DELETE_ITEMS, { title: "Miku" }, ["Moved to Trash", "Miku"], ["Restored", "Miku"]],
  [
    DELETE_ITEMS,
    { trashed: 0, title: "Miku" },
    ["Removed from Order", "Miku"],
    ["Back in Order", "Miku"],
  ],
  [
    DELETE_ITEMS,
    { count: 2, trashed: 0, title: null },
    ["Removed from Order", "2 items"],
    ["Back in Order", "2 items"],
  ],
  [
    DELETE_ITEMS,
    { count: 3, trashed: 2, title: null },
    ["Removed from Order", "2 in Trash, 1 in Collection"],
    ["Back in Order", "3 items"],
  ],
  [
    REMOVE_MEMBER,
    { trashed: 0, title: "Favorites" },
    ["Removed from List", "Favorites"],
    ["Back in List", "Favorites"],
  ],
  [
    REMOVE_MEMBER,
    { count: 3, trashed: 0, title: "Favorites" },
    ["3 removed from List", "Favorites"],
    ["Back in List", "Favorites"],
  ],
])("%s that took %o says %o, and once undone %o", async (button, answer, said, undone) => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("batch", answer);
  const restored = button === REMOVE_MEMBER ? 1 : (answer.count ?? 1);
  server.onRestore = () => Response.json({ ...ALL_BACK, restored });
  await user.click(screen.getByRole("button", { name: button }));
  await toastSaying(...said);

  await undoKey();
  await toastSaying(...undone);
});

test.each<[string, string, number, readonly [string, string]]>([
  ["two Lists", DELETE_LIST, 1, ["Restored", "1 List"]],
  ["three Order Items", DELETE_ITEMS, 2, ["Back in Order", "2 items"]],
])(
  "an Undo of %s counts only what came back once one was deleted forever",
  async (_what, button, restored, undone) => {
    const { user, undoKey } = await renderScreen();
    const count = restored + 1;
    server.onDelete = () => deleted("batch", { count, trashed: 2, title: null });
    server.onRestore = () => Response.json({ ...ALL_BACK, restored });
    await user.click(screen.getByRole("button", { name: button }));
    await screen.findByRole("button", { name: /^Undo/u });

    await undoKey();
    await toastSaying(...undone);
  },
);

test("a second Undo of what stayed counts only what that one brought back", async () => {
  const { remove, undoKey } = await renderScreen();
  server.onDelete = (id) => deleted(id, { count: 3, trashed: 3, title: null });
  await remove("Miku");
  await toastSaying("Moved to Trash", "3 Lists");
  const left = [{ id: "t-1", title: "Rin", reason: "orderGone" as const }];
  server.onRestore = () => Response.json({ ...ALL_BACK, restored: 2, left });
  await undoKey();
  await screen.findByText("Not fully restored");

  server.onRestore = () => Response.json(ALL_BACK);
  await undoKey();
  await toastSaying("Restored", "1 List");
});

test("the notice of a partial Undo stays until a retry brings the rest back", async () => {
  const { remove, undoKey } = await renderScreen();
  server.onDelete = (id) => deleted(id, { count: 5, trashed: 5, title: null });
  await remove("Miku");
  await toastSaying("Moved to Trash", "5 Lists");
  const leaves = (count: number) => () =>
    Response.json({ ...ALL_BACK, restored: 1, left: leftFor("orderGone", count) });
  server.onRestore = leaves(4);
  await undoKey();
  await screen.findByText("1 List restored, 4 in Trash.");

  server.onRestore = () => new Response("Not now", { status: 409 });
  await undoKey();
  await screen.findByText("Couldn't restore");
  await settled();
  expect(screen.queryByText("1 List restored, 4 in Trash.")).not.toBeNull();

  server.onRestore = leaves(3);
  await undoKey();
  await screen.findByText("1 List restored, 3 in Trash.");
  await waitFor(() => expect(screen.queryByText("1 List restored, 4 in Trash.")).toBeNull());

  server.onRestore = () => Response.json(ALL_BACK);
  await undoKey();
  await toastSaying("Restored", "1 List");
  await waitFor(() => expect(screen.queryByText("Not fully restored")).toBeNull());
});

test("an Undo of items that all stayed in other orders never says one came back", async () => {
  const { user, undoKey } = await renderScreen();
  server.onDelete = () => deleted("items", { count: 2, trashed: 0, title: null });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from Order", "2 items");
  const skipped = { ...ALL_BACK.skipped, itemsInAnotherOrder: 2 };
  server.onRestore = () => Response.json({ ...ALL_BACK, restored: 2, skipped });

  await undoKey();
  await toastSaying("Not fully restored", "0 items restored.\n2 stayed in another Order.");
});

test("the toast offers Undo only once the server has answered the delete", async () => {
  const { remove } = await renderScreen();
  const answer = heldAnswer();
  server.onDelete = () => answer.promise;
  await remove("Miku");
  await settled();
  expect(screen.queryByRole("button", { name: /^Undo/u })).toBeNull();

  await answer.send(deleted("Miku"));
  await toastSaying("Moved to Trash", "Miku");
  screen.getByRole("button", { name: /^Undo/u });
});

test.each([
  ["that works", () => Response.json(ALL_BACK), "Restored", "Miku"],
  ["the server refuses", () => new Response(null, { status: 500 }), "Couldn't restore", undefined],
])("two presses of one Undo %s send one restore", async (_how, answerOf, title, description) => {
  const { remove } = await renderScreen();
  server.onRestore = answerOf;
  await remove("Miku");
  const button = await screen.findByRole("button", { name: /^Undo/u });
  act(() => {
    button.click();
    button.click();
  });
  await toastSaying(title, description);
  await settled();
  expect(server.writes).toEqual(["delete Miku", "restore batch-Miku"]);
});

test.each([DELETE_LIST, REMOVE_MEMBER, DELETE_ITEMS])(
  "two presses of %s with no gap between them send one delete",
  async (name) => {
    await renderScreen();
    const button = screen.getByRole("button", { name });
    act(() => {
      button.click();
      button.click();
    });
    await settled();
    expect(server.writes).toHaveLength(1);
  },
);

test.each([
  ["an Order", () => useOrdersMutations().handleDeleteOrders],
  ["a Collection Item", () => useCollectionMutations().handleDeleteCollectionItems],
])(
  "%s deleted in its list and again on its own page is deleted once",
  async (_record, useDelete) => {
    const queryClient = new QueryClient();
    const open = () =>
      renderHook(useDelete, {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      });
    const answer = heldAnswer();
    server.onDelete = () => answer.promise;

    const list = open();
    const first = list.result.current(new Set(["alpha"]));
    await settled();
    list.unmount();
    const ownPage = open();
    const again = ownPage.result.current(new Set(["alpha"]));
    await settled();
    expect(server.writes).toEqual(["delete alpha"]);

    await answer.send(deleted("alpha"));
    const saved = await Promise.all([first, again]);
    expect(saved.map(({ status }) => status)).toEqual(["ok", "ok"]);
    expect(server.writes).toEqual(["delete alpha"]);
  },
);

test("a second record deleted at once is deleted too, and one brought back can go again", async () => {
  const { remove, undoKey } = await renderScreen();
  act(() => {
    screen.getByRole("button", { name: "Delete Miku" }).click();
    screen.getByRole("button", { name: "Delete Rin" }).click();
  });
  await toastSaying("Moved to Trash", "Rin");
  await undoKey();
  await toastSaying("Restored", "Rin");
  await remove("Rin");
  await wrote("delete Miku", "delete Rin", "restore batch-Rin", "delete Rin");
});

test("an account change drops the Undos still waiting and says nothing about the one under way", async () => {
  const { remove, undoKey, changeAccount } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");
  const answer = heldAnswer();
  server.onRestore = () => answer.promise;
  await undoKey();
  await undoKey();
  await wrote("delete Miku", "delete Rin", "restore batch-Rin");

  changeAccount();
  await answer.send(
    Response.json({ ...ALL_BACK, left: [{ id: "t-1", title: "Rin", reason: "orderGone" }] }),
  );
  await undoKey();
  await settled();

  expect(server.writes).toEqual(["delete Miku", "delete Rin", "restore batch-Rin"]);
  expect(document.querySelector("[data-slot='toast']:not([data-ending-style])")).toBeNull();
});

test("an account change says nothing about an Undo that then fails", async () => {
  const { remove, undoKey, changeAccount } = await renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const answer = heldAnswer();
  server.onRestore = () => answer.promise;
  await undoKey();
  await wrote("delete Miku", "restore batch-Miku");

  changeAccount();
  await answer.send(new Response("This is no longer in Trash", { status: 404 }));
  await settled();

  expect(document.querySelector("[data-slot='toast']:not([data-ending-style])")).toBeNull();
});

test("an account change before Restoring… shows keeps it from showing later", async () => {
  const { remove, undoKey, changeAccount } = await renderScreen();
  server.onDelete = () => new Promise(() => {});
  await remove("Miku");
  await undoKey();
  changeAccount();
  await act(() => Bun.sleep(500));
  expect(screen.queryByText("Restoring…")).toBeNull();
});

test("a delete and its Undo still waiting for the network hold up nothing of the next account's", async () => {
  const { remove, undoKey, changeAccount } = await renderScreen();
  onlineManager.setOnline(false);
  try {
    await remove("Miku");
    await undoKey();
    await screen.findByText("Restoring…");
    changeAccount();
  } finally {
    onlineManager.setOnline(true);
  }
  await waitFor(() => {
    if (document.querySelector("[data-slot='toast']:not([data-ending-style])"))
      throw new Error("a toast is still there");
  });

  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");
  await undoKey();
  await wrote("delete Rin", "restore batch-Rin");
});
