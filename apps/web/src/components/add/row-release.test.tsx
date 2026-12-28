import { beforeEach, expect, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseJson } from "@myakiba/utils/parse-json";
import * as z from "zod";
import { fakePick } from "../../../test/fake-extension";
import {
  DRAFT_KEY,
  item,
  loadExtension,
  openAddPage,
  refused,
  resetServer,
  seedDraft,
  seedItems,
  server,
} from "../../../test/add-app";

const ITEM_ID = "miku00000001";
const MFC_ID = 98_777;
const GONE_RELEASE = "00000000-0000-4000-8000-000000000001";
const LATEST_RELEASE = "00000000-0000-4000-8000-000000000002";

const gone = {
  id: GONE_RELEASE,
  itemId: ITEM_ID,
  date: { start: "2026-05-01", precision: "day" },
  type: "Limited",
  barcode: null,
  price: 2_500_000,
  priceCurrency: "JPY",
} as const;
const latest = {
  id: LATEST_RELEASE,
  itemId: ITEM_ID,
  date: { start: "2027-01-15", precision: "day" },
  type: "Resale",
  barcode: null,
  price: 500_000,
  priceCurrency: "USD",
} as const;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  const { itemId: _itemId, ...latestRelease } = latest;
  seedItems(item(ITEM_ID, { title: "Hatsune Miku", externalId: MFC_ID, latestRelease }));
  seedDraft([{ itemId: ITEM_ID, overrides: { releaseId: GONE_RELEASE }, selected: true }]);
  const { commitAnswer } = server;
  server.commitAnswer = async (body) =>
    body.rows.every(
      ({ itemId, releaseId }) =>
        releaseId === undefined ||
        (server.releases.get(itemId) ?? []).some(({ id }) => id === releaseId),
    )
      ? commitAnswer(body)
      : refused(404, "A chosen release is not a release of its item");
});

const storedDraft = z.object({
  value: z.array(z.object({ overrides: z.object({ releaseId: z.string().optional() }) })),
});
const storedChoices = (): readonly (string | null)[] =>
  parseJson(storedDraft, sessionStorage.getItem(DRAFT_KEY) ?? "")
    .unwrap()
    .value.map(({ overrides }) => overrides.releaseId ?? null);
const releaseControl = () => screen.getByRole("combobox", { name: "Release for Hatsune Miku" });

async function addsWithNoChosenRelease(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(storedChoices()).toEqual([null]));
  expect(releaseControl().textContent).toContain("01/15/2027");
  await user.click(screen.getByRole("button", { name: "Add 1 to collection" }));
  await screen.findByText("Added 1 to your collection");
  expect(server.commits).toHaveLength(1);
  expect(server.commits[0]?.rows[0]?.releaseId).toBeUndefined();
}

test("a row drops a chosen release its Item no longer has, and saves as a fresh row does", async () => {
  server.releases.set(ITEM_ID, [latest]);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));

  await addsWithNoChosenRelease(user);
});

async function pickRefreshesItem(
  extension: ReturnType<typeof loadExtension>,
  left: readonly (typeof gone | typeof latest)[],
) {
  server.releases.set(ITEM_ID, left);
  server.uploadAnswer = async (mfcItemId) => ({
    data: {
      saved: "refreshed",
      itemId: ITEM_ID,
      mfcItemId,
      picture: "unchanged",
      selections: { moved: 0, cleared: 0 },
    },
    error: null,
  });
  extension.setPicks([fakePick(MFC_ID, "Hatsune Miku")]);
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await waitFor(() => expect(server.uploads).toEqual([MFC_ID]));
}

test("a row drops its chosen release when a pick refreshes its Item and deletes that release", async () => {
  server.releases.set(ITEM_ID, [gone, latest]);
  const extension = loadExtension({});
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await waitFor(() => expect(releaseControl().textContent).toContain("05/01/2026"));
  expect(storedChoices()).toEqual([GONE_RELEASE]);

  await pickRefreshesItem(extension, [latest]);

  await addsWithNoChosenRelease(user);
});

test("a row that chose its Item's latest release drops it once a pick deletes it, though the Item fails to reload", async () => {
  seedDraft([{ itemId: ITEM_ID, overrides: { releaseId: LATEST_RELEASE }, selected: true }]);
  server.releases.set(ITEM_ID, [gone, latest]);
  const extension = loadExtension({});
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await waitFor(() => expect(releaseControl().textContent).toContain("01/15/2027"));

  server.itemsFailure = refused(503, "down");
  await pickRefreshesItem(extension, [gone]);

  await addsWithNoChosenRelease(user);
});

test("a row keeps a chosen release its Item still has", async () => {
  server.releases.set(ITEM_ID, [gone, latest]);
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await waitFor(() => expect(releaseControl().textContent).toContain("05/01/2026"));

  await user.click(screen.getByRole("button", { name: "Add 1 to collection" }));
  await screen.findByText("Added 1 to your collection");
  expect(server.commits[0]?.rows[0]?.releaseId).toBe(GONE_RELEASE);
  expect(storedChoices()).toEqual([]);
});

const chosen = { ...gone, price: 4000, priceCurrency: "USD" } as const;
const shownRelease = () => ({
  release: releaseControl().textContent,
  price: screen
    .getByRole("textbox", { name: "Price for Hatsune Miku" })
    .getAttribute("placeholder"),
  orderReleaseDate: screen.getByRole("button", { name: "Release Date" }).textContent,
});
const choose = async (user: ReturnType<typeof userEvent.setup>, destination: string) => {
  await user.click(await screen.findByRole("combobox", { name: "Where these go" }));
  await user.click(await screen.findByRole("option", { name: destination }));
};
const readsSettle = () => act(() => Bun.sleep(100));
const NOT_LOADED = { release: "—", price: "—", orderReleaseDate: "—" };
const CHOSEN_SHOWN = {
  release: "05/01/2026Limited$40.00",
  price: "$40.00",
  orderReleaseDate: "05/01/2026",
};

test("until its chosen release loads, a row shows none, not its Item's latest", async () => {
  server.releases.set(ITEM_ID, [chosen, latest]);
  let read = () => {};
  server.releasesGate = new Promise<void>((resolve) => {
    read = resolve;
  });
  const user = userEvent.setup();
  openAddPage("/add?to=order-new");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  expect(shownRelease()).toEqual(NOT_LOADED);

  read();
  await waitFor(() => expect(shownRelease()).toEqual(CHOSEN_SHOWN));
});

test("a chosen release that fails to load says so, and Retry recovers it", async () => {
  server.releases.set(ITEM_ID, [chosen, latest]);
  server.releasesFailure = refused(503, "down");
  const user = userEvent.setup();
  openAddPage("/add?to=order-new");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Failed to get item releases");
  expect(shownRelease()).toEqual(NOT_LOADED);

  await user.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("alert");
  expect(document.activeElement).not.toBe(document.body);

  server.releasesFailure = null;
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(shownRelease()).toEqual(CHOSEN_SHOWN));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a row that chose its Item's latest release shows it at once, with no notice when the read fails", async () => {
  seedDraft([{ itemId: ITEM_ID, overrides: { releaseId: LATEST_RELEASE }, selected: true }]);
  server.releasesFailure = refused(503, "down");
  const user = userEvent.setup();
  openAddPage("/add?to=order-new");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));

  expect(shownRelease()).toEqual({
    release: "01/15/2027Resale$5,000.00",
    price: "$5,000.00",
    orderReleaseDate: "01/15/2027",
  });
  await readsSettle();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the notice for a chosen release shows only while the page shows releases", async () => {
  server.releasesFailure = refused(503, "down");
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await screen.findByText(/^Failed to get item releases/u);

  await choose(user, "Item Database");
  expect(screen.queryByText(/^Failed to get item releases/u)).toBeNull();

  await choose(user, "Collection");
  await screen.findByText(/^Failed to get item releases/u);
});

test("a row whose Item failed to load shows one notice, for the Item", async () => {
  server.itemsFailure = refused(503, "down");
  server.releasesFailure = refused(503, "down");
  openAddPage("/add?to=collection");
  await screen.findByRole("alert");
  await readsSettle();
  expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
});
