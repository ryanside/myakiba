import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseJson } from "@myakiba/utils/parse-json";
import * as z from "zod";
import {
  item,
  loadExtension,
  openAddPage,
  refused,
  seedItems,
  server,
  seedDraft,
  draftItemIds,
  USER,
  ITEM_ID,
  startWithTwoItems,
  draft,
  rowsLoaded,
} from "../../../test/add-app";
import { click } from "../../../test/add-controls";
import { captureIdOf, fakePick } from "../../../test/fake-extension";
import { elapse, stopFakeTime } from "../../../test/fake-time";

beforeEach(() => {
  jest.useFakeTimers();
  startWithTwoItems();
});
afterEach(() => {
  stopFakeTime();
});

const rowCheckboxes = () => screen.queryAllByRole("checkbox", { name: /^Select (?!all)/u });
const waitingItemIds = (): readonly string[] => {
  const stored = sessionStorage.getItem("myakiba:account:add-waiting");
  return stored === null
    ? []
    : parseJson(z.object({ value: z.array(z.string()) }), stored).unwrap().value;
};

test("a full page says how many wait, in a status region too, and a removed row lets one in", async () => {
  seedDraft(
    Array.from({ length: 100 }, (_, index) => ({
      itemId: `row${String(index).padStart(9, "0")}`,
      overrides: {},
      selected: true,
    })),
  );
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage();
  await user.click(await screen.findByRole("button", { name: "Search myakiba" }));
  const box = await screen.findByRole("combobox", { name: "Search myakiba" });
  await user.type(box, "miku");
  await screen.findByRole("option", { name: /Hatsune Miku/u });
  await waitFor(() => expect(screen.getByRole("listbox").getAttribute("aria-busy")).toBe("false"));
  await user.keyboard("{Enter}");
  await user.keyboard("{Escape}");

  const waitingText = "1 more item waits and comes in as you add or remove these.";
  await waitFor(() =>
    expect(screen.getAllByRole("note").some(({ textContent }) => textContent === waitingText)).toBe(
      true,
    ),
  );
  expect(screen.getAllByRole("status").some(({ textContent }) => textContent === waitingText)).toBe(
    true,
  );

  await user.click(screen.getAllByRole("button", { name: "Remove this row" })[0] as HTMLElement);
  await waitFor(() => expect(screen.queryAllByText(waitingText)).toEqual([]));
  expect(draftItemIds()).toContain(ITEM_ID);
});

test("picks past the row cap wait on the page and come in as rows are committed", async () => {
  const mfcIds = Array.from({ length: 101 }, (_, index) => 10_000 + index);
  seedItems(...mfcIds.map((mfcId) => item(`item-${mfcId}`, { title: `Pick ${mfcId}` })));
  const extension = loadExtension({ picks: mfcIds.map((mfcId) => fakePick(mfcId, null)) });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=none");

  await waitFor(
    () => expect(extension.acknowledged.flatMap(({ captureIds }) => captureIds)).toHaveLength(101),
    { timeout: 15_000 },
  );
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(100));

  const kept = draftItemIds() ?? [];
  await click(user, "Keep 100 in Item Database");
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(1));
  expect(new Set([...kept, ...(draftItemIds() ?? [])])).toEqual(
    new Set(mfcIds.map((mfcId) => `item-${mfcId}`)),
  );
});

test("Items waiting past the row cap survive a reload, before and after a commit", async () => {
  const mfcIds = Array.from({ length: 103 }, (_, index) => 20_000 + index);
  const allIds = mfcIds.map((mfcId) => `item-${mfcId}`);
  seedItems(...mfcIds.map((mfcId) => item(`item-${mfcId}`, { title: `Pick ${mfcId}` })));
  const extension = loadExtension({ picks: mfcIds.map((mfcId) => fakePick(mfcId, null)) });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=none");
  await waitFor(
    () => expect(extension.acknowledged.flatMap(({ captureIds }) => captureIds)).toHaveLength(103),
    { timeout: 15_000 },
  );
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(100));
  cleanup();

  openAddPage("/add?to=none");
  await waitFor(() =>
    expect(
      screen
        .getAllByRole("note")
        .some(
          ({ textContent }) =>
            textContent === "3 more items wait and come in as you add or remove these.",
        ),
    ).toBe(true),
  );
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(100));
  const kept = draftItemIds() ?? [];
  expect(new Set([...kept, ...waitingItemIds()])).toEqual(new Set(allIds));

  await click(user, "Keep 100 in Item Database");
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(3));
  cleanup();

  openAddPage("/add?to=none");
  await waitFor(() => expect(rowCheckboxes()).toHaveLength(3));
  const left = draftItemIds() ?? [];
  expect(left).toHaveLength(3);
  expect(waitingItemIds()).toEqual([]);
  expect(new Set([...kept, ...left])).toEqual(new Set(allIds));
  expect(screen.queryAllByText(/more items? waits?/u)).toEqual([]);
});

test("the status region reads failed picks and waiting Items as two sentences", async () => {
  seedDraft(
    Array.from({ length: 100 }, (_, index) => ({
      itemId: `row${String(index).padStart(9, "0")}`,
      overrides: {},
      selected: true,
    })),
  );
  sessionStorage.setItem(
    "myakiba:account:add-waiting",
    JSON.stringify({ userId: USER.id, value: [ITEM_ID] }),
  );
  server.uploadAnswer = async () => refused(503, "down");
  loadExtension({ picks: [fakePick(98_777, "Picked Miku")] });
  openAddPage();

  await waitFor(() =>
    expect(screen.getAllByRole("status").map(({ textContent }) => textContent)).toContain(
      "1 pick could not be saved. 1 more item waits and comes in as you add or remove these.",
    ),
  );
});

test("a pick arrives on window focus and on the tab showing, and a hidden tab takes nothing", async () => {
  seedItems(item("item-98777", { title: "Picked Miku", externalId: 98_777 }));
  const extension = loadExtension({});
  openAddPage();
  await screen.findByText("No items yet");
  const takes = () =>
    extension.posted.filter(({ message }) => message.request.type === "take-picks").length;
  await waitFor(() => expect(takes()).toBe(1));

  extension.setPicks([fakePick(98_777, "Picked Miku")]);
  const visibility = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
  const showing = (state: "visible" | "hidden") =>
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });

  showing("hidden");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await elapse(100);
  expect(server.uploads).toEqual([]);
  expect(screen.queryByRole("checkbox", { name: "Select Picked Miku" })).toBeNull();

  showing("visible");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await screen.findByRole("checkbox", { name: "Select Picked Miku" });
  expect(server.uploads).toEqual([98_777]);

  seedItems(item("item-112233", { title: "Picked Rem", externalId: 112_233 }));
  extension.setPicks([fakePick(112_233, "Picked Rem")]);
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await screen.findByRole("checkbox", { name: "Select Picked Rem" });
  expect(server.uploads).toEqual([98_777, 112_233]);
  if (visibility) delete (document as { visibilityState?: unknown }).visibilityState;
});

test("a rejected pick shows the server's own message, Retry, Discard and the MFC link", async () => {
  server.uploadAnswer = async () => refused(400, "This page is not an item we can read.");
  loadExtension({ picks: [fakePick(98_777, "Picked Miku")] });
  openAddPage();

  await screen.findByText("This page is not an item we can read.");
  expect(screen.getByRole("button", { name: "Retry Picked Miku" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Discard Picked Miku" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Open on MFC" }).getAttribute("href")).toBe(
    "https://myfigurecollection.net/item/98777",
  );
});

test("a pick with no title reads as its MFC item, and a failed Discard says so in a toast", async () => {
  server.uploadAnswer = async () => refused(503, "down");
  const extension = loadExtension({ picks: [fakePick(98_777, null)] });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage();

  await screen.findByText("MFC item #98777");
  await screen.findByRole("button", { name: "Discard MFC item #98777" });
  extension.setInstalled(false);
  await click(user, "Discard MFC item #98777");

  await screen.findByRole("button", { name: "Discard MFC item #98777" });
  await waitFor(() =>
    expect(
      within(screen.getByRole("region", { name: /Notifications/u })).getByText(
        "The extension stopped. Reload the page to see your picks.",
      ),
    ).toBeDefined(),
  );
});

test("a failed retry shows its new reason on the row, and Discard removes the pick", async () => {
  server.uploadAnswer = async () => refused(503, "down");
  const extension = loadExtension({ picks: [fakePick(98_777, "Picked Miku")] });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage();
  await screen.findByText("myakiba could not save this item.");

  server.uploadAnswer = async () => refused(429, "slow down");
  await click(user, "Retry Picked Miku");
  await screen.findByText(/added a lot of items this hour/u);

  await click(user, "Discard Picked Miku");
  await waitFor(() => expect(screen.queryByText("Picked Miku")).toBeNull());
  expect(extension.acknowledged).toEqual([
    { type: "picks-discarded", captureIds: [captureIdOf(98_777)] },
  ]);
});

test("picks list after rows, where a saved one lands", async () => {
  const held: (() => void)[] = [];
  server.uploadAnswer = async () => {
    await new Promise<void>((resolve) => {
      held.push(resolve);
    });
    return refused(503, "down");
  };
  draft(ITEM_ID);
  loadExtension({ picks: [fakePick(112_233, "Another pick")] });
  openAddPage();
  await screen.findByText("Another pick");
  await rowsLoaded();
  const [first, second] = document.querySelectorAll("tbody tr");
  expect(first?.textContent).toContain("Hatsune Miku");
  expect(second?.textContent).toContain("Another pick");
  await act(async () => {
    for (const release of held) release();
  });
});

const announced = (text: string) =>
  waitFor(() =>
    expect(screen.getAllByRole("status").some(({ textContent }) => textContent === text)).toBe(
      true,
    ),
  );

test("what changes on the page is announced", async () => {
  seedItems(item("item-98777", { title: "Picked Miku", externalId: 98_777 }));
  loadExtension({ picks: [fakePick(98_777, "Picked Miku")] });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage();
  await screen.findByRole("checkbox", { name: "Select Picked Miku" });
  await announced("A picked item is ready to add");

  await click(user, "Search myakiba");
  const box = await screen.findByRole("combobox", { name: "Search myakiba" });
  await user.type(box, "Rem");
  await user.click(await screen.findByRole("option", { name: /^Rem/u }));
  await announced("Added Rem");
  await user.keyboard("{Escape}");

  await click(user, "Remove Rem");
  await announced("Removed Rem");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Picked Miku" }));

  await click(user, "Remove Picked Miku");
  await announced("Removed Picked Miku");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search myakiba" }));
});

test("each pick that lands is announced, though several land in a row", async () => {
  const picks = [98_777, 98_778, 98_779];
  seedItems(...picks.map((id) => item(`item-${id}`, { title: `Picked ${id}`, externalId: id })));
  loadExtension({ picks: picks.map((id) => fakePick(id, `Picked ${id}`)) });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage();
  await announced("3 picked items are ready to add");

  await click(user, "Remove Picked 98777");
  await announced("Removed Picked 98777");
});

test("a commit clears the picks' announcement, so the next pick is announced again", async () => {
  seedItems(item("item-98777", { title: "Picked Miku", externalId: 98_777 }));
  loadExtension({ picks: [fakePick(98_777, "Picked Miku")] });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=collection");
  await rowsLoaded();
  await announced("A picked item is ready to add");

  await click(user, "Add 1 to collection");

  await waitFor(() => expect(screen.queryByText("A picked item is ready to add")).toBeNull());
});
