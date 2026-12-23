import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import { useState } from "react";
import type { Deleted, Restored } from "@myakiba/contracts/trash/schema";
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
import { forgetDeletions } from "@/data/undo";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { stubFetch } from "../../test/app-route";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

const ALL_BACK: Restored = {
  restored: 1,
  left: [],
  missing: 0,
  skipped: { itemsInAnotherOrder: 0, itemsGone: 0, ordersGone: 0, releasesGone: 0, listPlaces: 0 },
};

type Answer = Response | Promise<Response>;
const server = {
  /** Every request that writes, in order: the ids a delete names, or the batch a restore does. */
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
    const id = (body.listIds ?? body.memberIds ?? body.collectionIds ?? []).join(",");
    server.writes.push(`delete ${id}`);
    return server.onDelete(id);
  });
});

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
  cleanup();
});

function Screen() {
  useUndoKeys();
  const lists = useResourceMutation(deleteListsCommand);
  const members = useResourceMutation(removeListMembersCommand);
  const orderItems = useResourceMutation(deleteOrderItemsCommand);
  const [dialogOpen, setDialogOpen] = useState(false);
  return (
    <>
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

function renderScreen() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <Screen />
      </Toaster>
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ delay: null });
  return {
    user,
    remove: (id: string) => user.click(screen.getByRole("button", { name: `Delete ${id}` })),
    undoKey: () => user.keyboard("{Meta>}z{/Meta}"),
  };
}

const wrote = (...writes: string[]) => waitFor(() => expect(server.writes).toEqual(writes));

/** The toast that shows both texts. A toast's box is found by its slot, since dialogs share its role. */
async function toastSaying(title: string, description: string): Promise<HTMLElement> {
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

const settled = () => act(() => Bun.sleep(50));

/** An answer the test sends when it is ready. */
function heldAnswer() {
  const { promise, resolve } = Promise.withResolvers<Response>();
  return { promise, send: (response: Response) => act(async () => resolve(response)) };
}

test("a delete says where the record went, and the toast's button brings that one back", async () => {
  const { user, remove } = renderScreen();
  await remove("Miku");
  const miku = await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");

  await user.click(within(miku).getByRole("button", { name: "Undo" }));

  await toastSaying("Restored", "Miku");
  await wrote("delete Miku", "delete Rin", "restore batch-Miku");
});

test("the keys undo the newest delete, then the one before, and each only once", async () => {
  const { remove, undoKey } = renderScreen();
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
  const { user, remove } = renderScreen();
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
  const { remove } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  fireEvent.keyDown(document.body, { key, code: "KeyZ", ctrlKey: true });
  await wrote("delete Miku", "restore batch-Miku");
});

test.each([
  ["German", "y"],
  ["Dvorak", ";"],
])("the key in Z's place on a %s keyboard types %s and undoes nothing", async (_layout, key) => {
  const { remove } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  fireEvent.keyDown(document.body, { key, code: "KeyZ", ctrlKey: true });
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);
});

test("a delete the button undid is not undone again by the keys", async () => {
  const { user, remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  const rin = await toastSaying("Moved to Trash", "Rin");

  await user.click(within(rin).getByRole("button", { name: "Undo" }));
  await undoKey();

  await wrote("delete Miku", "delete Rin", "restore batch-Rin", "restore batch-Miku");
});

test("the keys undo a delete the server has not answered yet, not an older one", async () => {
  const { remove, undoKey } = renderScreen();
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
  const { remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const answer = heldAnswer();
  server.onDelete = () => answer.promise;
  await remove("Rin");
  await undoKey();

  await answer.send(new Response("Failed", { status: 500 }));
  await screen.findByText("Failed to delete List");
  await settled();
  expect(server.writes).toEqual(["delete Miku", "delete Rin"]);

  await undoKey();
  await wrote("delete Miku", "delete Rin", "restore batch-Miku");
});

test("the keys stay the browser's in a text field and in an open dialog", async () => {
  const { user, remove, undoKey } = renderScreen();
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

test("the keys stay the browser's in an open cell editor", async () => {
  const { user, remove, undoKey } = renderScreen();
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
  const { user, remove } = renderScreen();
  await remove("Miku");
  const offered = await toastSaying("Moved to Trash", "Miku");
  server.onRestore = () => new Response(null, { status: 500 });
  await user.click(within(offered).getByRole("button", { name: "Undo" }));
  const failed = await toastSaying("Couldn't restore", "The server didn't answer.");

  server.onRestore = () => Response.json(ALL_BACK);
  await user.click(within(failed).getByRole("button", { name: "Try again" }));

  await toastSaying("Restored", "Miku");
});

test("an Undo the server refuses says why and lets the keys reach the delete before it", async () => {
  const { remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");
  const reason = "Its order is gone. Restore the order first.";
  server.onRestore = (batchId) =>
    batchId === "batch-Rin" ? new Response(reason, { status: 409 }) : Response.json(ALL_BACK);

  await undoKey();
  await toastSaying("Couldn't restore", reason);
  await undoKey();
  await toastSaying("Restored", "Miku");

  server.onRestore = () => Response.json(ALL_BACK);
  await undoKey();
  await toastSaying("Restored", "Rin");
});

test("an Undo of something no longer in Trash says so and is not offered again", async () => {
  const { remove, undoKey } = renderScreen();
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

test("an Undo that brought back only part says what stayed and why", async () => {
  const { remove, undoKey } = renderScreen();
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

  await toastSaying(
    "Restored 2 of 3",
    [
      "Rin: Its order is gone. Restore the order first.",
      "1 item is in another order now, so it stayed there.",
      "2 places in Lists didn't come back, because the List or the record is gone.",
    ].join("\n"),
  );
});

test("taking records out of a List never says they went to Trash", async () => {
  const { user, undoKey } = renderScreen();
  server.onDelete = () => deleted("m-1", { trashed: 0, title: "Favorites" });
  await user.click(screen.getByRole("button", { name: "Remove member" }));
  await toastSaying("Removed from List", "Favorites");

  await undoKey();
  await toastSaying("Back in List", "Favorites");
});

test("deleting Order Items says which went to Trash and which only left the Order", async () => {
  const { user } = renderScreen();
  server.onDelete = () => deleted("items", { count: 5, trashed: 3, title: null });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from order", "3 items moved to Trash, 2 still in your Collection");

  server.onDelete = () => deleted("items", { trashed: 0, title: "Miku" });
  await user.click(screen.getByRole("button", { name: "Delete order items" }));
  await toastSaying("Removed from order", "Miku");
});

test("another account cannot undo this one's deletes", async () => {
  const { remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");

  act(forgetDeletions);
  await undoKey();
  await settled();
  expect(server.writes).toEqual(["delete Miku"]);
});

test("an account change drops the Undos still waiting and says nothing about the one under way", async () => {
  const { remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  await remove("Rin");
  await toastSaying("Moved to Trash", "Rin");
  const answer = heldAnswer();
  server.onRestore = () => answer.promise;
  await undoKey();
  await undoKey();
  await wrote("delete Miku", "delete Rin", "restore batch-Rin");

  act(forgetDeletions);
  await answer.send(
    Response.json({ ...ALL_BACK, left: [{ id: "t-1", title: "Rin", reason: "orderGone" }] }),
  );
  await undoKey();
  await settled();

  expect(server.writes).toEqual(["delete Miku", "delete Rin", "restore batch-Rin"]);
  expect(document.querySelector("[data-slot='toast']:not([data-ending-style])")).toBeNull();
});

test("an account change says nothing about an Undo that then fails", async () => {
  const { remove, undoKey } = renderScreen();
  await remove("Miku");
  await toastSaying("Moved to Trash", "Miku");
  const answer = heldAnswer();
  server.onRestore = () => answer.promise;
  await undoKey();
  await wrote("delete Miku", "restore batch-Miku");

  act(forgetDeletions);
  await answer.send(new Response("This is no longer in Trash", { status: 404 }));
  await settled();

  expect(document.querySelector("[data-slot='toast']:not([data-ending-style])")).toBeNull();
});
