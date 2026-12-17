import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor } from "@testing-library/react";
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

configure({ asyncUtilTimeout: 3000 });
setDefaultTimeout(30_000);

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
  // The server's own rule: a chosen release must be one of its Item's.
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
afterEach(cleanup);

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

test("a row drops its chosen release when a pick refreshes its Item and deletes that release", async () => {
  server.releases.set(ITEM_ID, [gone, latest]);
  const extension = loadExtension({});
  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Details for Hatsune Miku" }));
  await waitFor(() => expect(releaseControl().textContent).toContain("05/01/2026"));
  expect(storedChoices()).toEqual([GONE_RELEASE]);

  server.releases.set(ITEM_ID, [latest]);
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
