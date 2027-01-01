import { describe, expect, spyOn, test } from "bun:test";
import { act, screen, waitFor, within } from "@testing-library/react";
import { toast } from "@/components/ui/toast";
import { elapseDuring, runOnFakeTime } from "../../test/fake-time";
import { frame } from "../../test/kanban-drag";
import {
  COLLECTION,
  currentClient,
  EVERY_HANDLE,
  EVERY_PAGE,
  open,
  ORDER_PAGE,
  startManualOrder,
  TITLES,
} from "../../test/manual-order";

startManualOrder();

describe.each(EVERY_PAGE)("%s", (_name, page) => {
  runOnFakeTime();

  test("has a handle on every row until another sort is picked, says why in the Sort menu, and gets them back with Manual", async () => {
    const list = await open(page.url);
    expect(list.handles()).toEqual(EVERY_HANDLE);

    await list.openSort();
    expect(screen.queryByText(/^To drag/)).toBeNull();
    await list.user.click(screen.getByRole("option", { name: "Created At" }));
    await waitFor(() => expect(list.handles()).toEqual([]));
    expect(list.server.reads.at(-1)).toContain("sort=createdAt");
    expect(screen.getByText(`To drag ${page.rows}, sort by Manual.`)).toBeTruthy();

    await list.user.click(screen.getByRole("option", { name: "Manual" }));
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
    expect(screen.queryByText(/^To drag/)).toBeNull();
  });

  test("has no handle and no menu move while it still shows the sort before Manual", async () => {
    const list = await open(page.url);
    await list.openSort();
    await list.user.click(screen.getByRole("option", { name: "Created At" }));
    await waitFor(() => expect(list.server.reads.at(-1)).toContain("sort=createdAt"));
    await waitFor(() => expect(list.handles()).toEqual([]));
    currentClient().removeQueries({ type: "inactive" });

    const answerLists = list.server.holdLists();
    await list.user.click(screen.getByRole("option", { name: "Manual" }));
    await waitFor(() => expect(screen.queryByText(/^To drag/)).toBeNull());
    await list.user.keyboard("{Escape}");
    expect(list.shown()).toEqual(TITLES);
    expect(list.handles()).toEqual([]);
    await list.openRowMenu("Beta");
    expect(screen.queryByRole("menuitem", { name: "Move to top" })).toBeNull();
    await list.user.keyboard("{Escape}");

    await act(async () => answerLists());
    await waitFor(() => expect(list.handles()).toEqual(EVERY_HANDLE));
  });

  test("moves a row to the bottom and another to the top at once, sends the second after the first, and keeps both", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]));
    await list.openRowMenu("Gamma");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));

    const { moves } = list.server;
    expect(moves).toHaveLength(1);
    await moves[0]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
    await waitFor(() => expect(moves).toHaveLength(2));
    await moves[1]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);

    expect(moves.map(({ path }) => path)).toEqual([page.move, page.move]);
    expect(moves.map(({ move }) => [move.anchorId, move.placement])).toEqual([
      [null, "after"],
      [null, "before"],
    ]);
    expect(list.currentUrl()).toBe(page.url);
  });

  test("puts a row back when its move fails and says why, and keeps the move made meanwhile", async () => {
    const added = spyOn(toast, "add");
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await list.openRowMenu("Gamma");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));

    await list.server.moves[0]?.answer(404);
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]));
    const toasts = added.mock.calls.map(([options]) => options);
    added.mockRestore();
    expect(toasts).toContainEqual(
      expect.objectContaining({ type: "error", description: "The server refused the move" }),
    );
    await waitFor(() => expect(list.server.moves).toHaveLength(2));
    await list.server.moves[1]?.answer();
    expect(list.shown()).toEqual(["Gamma", "Alpha", "Beta"]);
  });

  test("keeps a waiting move in place while the list is read again", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    const readsBefore = list.server.reads.length;
    await elapseDuring(20, () => currentClient().refetchQueries({ type: "active" }));
    expect(list.server.reads.length).toBeGreaterThan(readsBefore);
    expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
    await list.server.moves[0]?.answer();
    expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
  });

  test("reads the list again once a move is saved, and shows what another tab moved", async () => {
    const list = await open(page.url);
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    list.server.moveElsewhere({ movedIds: ["od-3", "co-3"], anchorId: null, placement: "before" });
    await list.server.moves[0]?.answer();
    await waitFor(() => expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]));
  });
});

test("a search first read while a move saves shows the move, and the one that waits behind it", async () => {
  const list = await open("/orders");
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await list.openRowMenu("Gamma");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
  const answerLists = list.server.holdLists();
  const searches = () => list.server.reads.filter((read) => /\/ids\?.*search=a/u.test(read));
  await list.user.type(screen.getByLabelText("Search Orders"), "a");
  await waitFor(() => expect(searches()).toHaveLength(1));

  await list.server.moves[0]?.answer();
  await act(async () => answerLists());
  await frame();
  expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
  expect(searches()).toHaveLength(2);

  await waitFor(() => expect(list.server.moves).toHaveLength(2));
  await list.server.moves[1]?.answer();
  expect(list.shown()).toEqual(["Gamma", "Beta", "Alpha"]);
});

test("an Order first expanded while a move of its items saves shows the move", async () => {
  const list = await open("/orders_/od-1");
  await list.openRowMenu("Alpha");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  await act(async () => list.goTo("/orders"));
  const [expand] = await screen.findAllByRole("button", { name: "Expand row" });
  if (!expand) throw new Error("No Order can expand");
  const answerLists = list.server.holdLists();
  await list.user.click(expand);
  await waitFor(() => expect(list.server.reads.at(-1)).toContain("/api/orders/od-1/items?"));

  await list.server.moves[0]?.answer();
  await act(async () => answerLists());
  const items = () =>
    [...document.querySelectorAll<HTMLElement>('tr[data-row^="co-"]')].map(
      (row) => row.dataset["row"],
    );
  await waitFor(() => expect(items()).toEqual(["co-2", "co-3", "co-1"]));
});

test("an item moved to the top gives its Order the first picture there, and on the Orders page after Back", async () => {
  const list = await open("/orders");
  const pictureIn = (place: Element | null | undefined) =>
    place?.querySelector("img")?.getAttribute("src");
  const onOrders = () => pictureIn(screen.queryAllByRole("link", { name: "View Alpha" })[0]);
  const onOrderPage = () =>
    pictureIn(screen.queryByRole("heading", { level: 1 })?.parentElement?.parentElement);
  await waitFor(() => expect(onOrders()).toContain("co-1.jpg"));
  await act(async () => list.goTo("/orders_/od-1"));
  await waitFor(() => expect(onOrderPage()).toContain("co-1.jpg"));

  await list.openRowMenu("Gamma");
  await list.user.click(await screen.findByRole("menuitem", { name: "Move to top" }));
  await waitFor(() => expect(list.server.moves).toHaveLength(1));
  await list.server.moves[0]?.answer();
  await waitFor(() => expect(onOrderPage()).toContain("co-3.jpg"));

  await act(async () => list.goTo("/orders"));
  await waitFor(() => expect(onOrders()).toContain("co-3.jpg"));
});

describe.each([
  [COLLECTION.name, COLLECTION],
  [ORDER_PAGE.name, ORDER_PAGE],
] as const)("on %s, an item's new price and its move that save at once", (_name, page) => {
  test.each([
    ["price", 0, 1],
    ["move", 1, 0],
  ] as const)("both show when the %s saves first", async (_first, first, second) => {
    const list = await open(page.url);
    const alpha = () => within(screen.getByText("Alpha").closest("tr") ?? document.body);
    const expectBoth = () => {
      expect(list.shown()).toEqual(["Beta", "Gamma", "Alpha"]);
      expect(alpha().getByRole("button", { name: "$12.50, edit Price" })).toBeTruthy();
    };
    await list.user.click(alpha().getByRole("button", { name: "Empty, edit Price" }));
    await list.user.keyboard("{Control>}a{/Control}12.50{Enter}");
    await waitFor(() => expect(list.server.moves).toHaveLength(1));
    await list.openRowMenu("Alpha");
    await list.user.click(await screen.findByRole("menuitem", { name: "Move to bottom" }));
    await waitFor(() => expect(list.server.moves).toHaveLength(2));
    expectBoth();
    await act(() => currentClient().refetchQueries({ type: "active" }));
    expectBoth();

    await list.server.moves[first]?.answer();
    expectBoth();
    await list.server.moves[second]?.answer();
    expectBoth();
    await waitFor(() => expect(currentClient().isFetching()).toBe(0));
    expectBoth();
  });
});
