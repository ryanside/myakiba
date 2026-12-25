import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  item,
  loadExtension,
  openAddPage,
  resetServer,
  seedItems,
  server,
} from "../../../test/add-app";

const ITEM_ID = "miku00000001";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  seedItems(item(ITEM_ID, { title: "Hatsune Miku", externalId: 98_777 }));
});
afterEach(cleanup);

const commitIds = () => server.commits.map(({ commitId }) => commitId);

async function loseTheAnswer(entry: string, button: string) {
  const { commitAnswer } = server;
  server.commitAnswer = () => new Promise(() => {});
  const user = userEvent.setup();
  openAddPage(entry);
  await user.click(await screen.findByRole("button", { name: button }));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  cleanup();
  server.commitAnswer = commitAnswer;
}

test("a reload mid-commit, then the same click, sends the same commitId", async () => {
  await loseTheAnswer(`/add?item=${ITEM_ID}&to=collection`, "Add 1 to collection");

  const user = userEvent.setup();
  openAddPage("/add?to=collection");
  await user.click(await screen.findByRole("button", { name: "Add 1 to collection" }));

  await screen.findByText("Added 1 to your collection");
  const [lost, retried] = commitIds();
  expect(retried).toBe(lost);
});
