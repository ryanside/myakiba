import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { stubRowLayout } from "../../test/arranged-pages";
import { frame, untilClicksLandAfterDrop } from "../../test/kanban-drag";
import {
  COLLECTION,
  currentClient,
  EVERY_HANDLE,
  open,
  ORDERS,
  startManualOrder,
  TITLES,
} from "../../test/manual-order";

startManualOrder();

describe("dragging an Order", () => {
  let layout: ReturnType<typeof stubRowLayout>;
  beforeEach(() => {
    layout = stubRowLayout();
  });
  afterEach(async () => {
    layout.mockRestore();
    await untilClicksLandAfterDrop();
  });

  const select = (list: Awaited<ReturnType<typeof open>>, title: string) => {
    const row = screen.getByText(title).closest("tr");
    if (!row) throw new Error(`No row holds ${title}`);
    return list.user.click(within(row).getByRole("checkbox", { name: /select/i }));
  };
  const press = async (title: string, ...codes: readonly string[]) => {
    const handle = screen.getByRole("button", { name: `Reorder ${title}` });
    await act(async () => handle.focus());
    for (const code of codes) {
      fireEvent.keyDown(handle, { code, key: code === "Space" ? " " : code });
      await frame();
    }
  };

  test("keeps the label on a mouse that moves on before the label first renders", async () => {
    await open("/orders");
    fireEvent.mouseDown(screen.getByRole("button", { name: "Reorder Alpha" }), {
      clientX: 450,
      clientY: 20,
    });
    act(() => {
      fireEvent.mouseMove(document, { clientX: 450, clientY: 30 });
      fireEvent.mouseMove(document, { clientX: 450, clientY: 40 });
    });
    await frame();
    fireEvent.mouseMove(document, { clientX: 450, clientY: 300 });
    await frame();
    const label = document.querySelector('[aria-hidden="true"].bg-popover')?.parentElement;
    if (!label) throw new Error("The drag has no label");
    const { y, height } = label.getBoundingClientRect();
    fireEvent.keyDown(document, { code: "Escape", key: "Escape" });
    await frame();
    expect(y + height / 2).toBe(300);
  });

  test("brings the whole selection, in the order it is listed", async () => {
    const list = await open("/orders");
    await select(list, "Beta");
    await select(list, "Alpha");
    await press("Beta", "Space", "ArrowDown", "Space");
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    expect(list.server.moves[0]?.move).toEqual({
      movedIds: ["od-1", "od-2"],
      anchorId: "od-3",
      placement: "after",
    });
    expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]);
  });

  test("moves nothing when it lands on another selected Order", async () => {
    const list = await open("/orders");
    await select(list, "Alpha");
    await select(list, "Beta");
    await press("Alpha", "Space", "ArrowDown", "Space");
    expect(list.server.moves).toEqual([]);
    expect(list.shown()).toEqual(TITLES);
  });

  test("stops at Escape and keeps the selection, which the next Escape clears", async () => {
    const list = await open("/orders");
    await select(list, "Alpha");
    await screen.findByText("1 order selected");
    await press("Alpha", "Space", "ArrowDown", "Escape");
    expect(list.server.moves).toEqual([]);
    expect(screen.getByText("1 order selected")).toBeTruthy();
    await press("Alpha", "Escape");
    await waitFor(() => expect(screen.queryByText("1 order selected")).toBeNull());
  });

  test.each([
    [5000, 1],
    [5001, 0],
  ])("a drop of %d Orders sends %d moves", async (selected, sent) => {
    const list = await open("/orders", selected + 1);
    await list.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await select(list, "Alpha");
    await press("Beta", "Space", "ArrowUp", "Space");
    expect(list.server.moves.map(({ move }) => move.movedIds.length)).toEqual(
      sent === 1 ? [selected] : [],
    );
  });
});

test.each([
  ["/orders?sort=total&order=asc", "To drag Orders, sort by Manual."],
  ["/orders?search=a", "To drag Orders, clear the search and filters."],
  ['/orders?status=["Ordered"]', "To drag Orders, clear the search and filters."],
  [
    "/collection?search=a&sort=price&order=asc",
    "To drag items, sort by Manual and clear the search and filters.",
  ],
] as const)("%s shows no handle and no menu move, and says why", async (url, note) => {
  const list = await open(url);
  expect(list.handles()).toEqual([]);
  await list.openRowMenu("Beta");
  await screen.findByRole("menuitem", { name: "Add to List" });
  expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
  await list.user.keyboard("{Escape}");
  await list.openSort();
  expect(screen.getByText(note)).toBeTruthy();
});

test.each([ORDERS, COLLECTION])(
  "the tiles of $name have handles, except in masonry",
  async ({ url }) => {
    const key = url.slice(1);
    localStorage.setItem(`${key}:viewMode`, JSON.stringify("grid"));
    const list = await open(url);
    expect(list.handles()).toEqual(EVERY_HANDLE);

    await list.user.click(screen.getByRole("button", { name: /gallery/i }));
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
    await list.user.click(screen.getByRole("button", { name: /masonry/i }));
    await waitFor(() => expect(list.handles()).toEqual([]));
    await list.openSort();
    expect(screen.getByText(/switch to Square\.$/)).toBeTruthy();
  },
);

test("a saved move does not pass for a newer read of the list", async () => {
  const list = await open("/orders");
  const readAt = () => currentClient().getQueryState(["orders", "ids", {}])?.dataUpdatedAt;
  const lastRead = readAt();
  expect(lastRead).toBeNumber();
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  const answerLists = list.server.holdLists();
  await list.server.moves[0]?.answer();
  expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
  expect(readAt()).toBe(lastRead);
  await act(async () => answerLists());
});

test.each([
  ["/orders?overdue=false&undated=false", ORDERS],
  ["/collection?undated=false", COLLECTION],
])("a saved move on %s stays while the list is read again", async (url, page) => {
  const list = await open(url);
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  const answerLists = list.server.holdLists();
  await list.server.moves[0]?.answer();
  expect(list.server.moves[0]?.path).toBe(page.move);
  expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
  await act(async () => answerLists());
});

test("clearing a sort from its column header returns to Manual Order", async () => {
  const list = await open("/orders?sort=title&order=asc");
  await list.user.click(screen.getByRole("button", { name: "Order" }));
  await list.user.click(await screen.findByRole("menuitem", { name: /asc/i }));
  await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
  expect(list.currentUrl()).toBe("/orders");
});

test("the items under an expanded Order cannot move there", async () => {
  const list = await open("/orders");
  const [expand] = screen.getAllByRole("button", { name: "Expand row" });
  if (!expand) throw new Error("No Order can expand");
  await list.user.click(expand);
  await waitFor(() => expect(screen.getAllByText("Beta")).toHaveLength(2));
  expect(list.handles()).toEqual(EVERY_HANDLE);
  const itemRow = screen.getAllByText("Beta")[0]?.closest("tr");
  if (!itemRow) throw new Error("No item row");
  await list.user.click(within(itemRow).getByRole("button", { name: "Open menu" }));
  await screen.findByRole("menuitem", { name: "Remove item" });
  expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
});
