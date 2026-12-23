import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fakePick } from "../../../test/fake-extension";
import {
  item,
  loadExtension,
  openAddPage,
  refused,
  reloadAddPage,
  resetServer,
  seedItems,
  server,
} from "../../../test/add-app";

configure({ asyncUtilTimeout: 3000 });
setDefaultTimeout(30_000);

const ITEM_ID = "miku00000001";
const OTHER_ID = "rem000000002";

type User = ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  seedItems(
    item(ITEM_ID, { title: "Hatsune Miku", externalId: 98_777 }),
    item(OTHER_ID, { title: "Rem", externalId: 112_233 }),
  );
});
afterEach(cleanup);

const field = (name: string) =>
  screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>(name, { exact: true });
const button = (name: string) => screen.findByRole("button", { name });
const chosen = () => screen.getByRole("combobox", { name: "Where these go" }).textContent;
const choose = async (user: User, name: string) => {
  await user.click(await screen.findByRole("combobox", { name: "Where these go" }));
  await user.click(await screen.findByRole("option", { name }));
};
const chooseList = async (user: User, title: string) => {
  await user.click(screen.getByRole("button", { name: "Lists" }));
  await user.click(await screen.findByRole("checkbox", { name: title }));
  await user.keyboard("{Escape}");
};

test("a reload keeps the destination, the Order's fields, the Wishlist and the Lists", async () => {
  server.lists.push({ id: "shelf0000001", title: "Display shelf" });
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=collection`);
  await button("Add 1 to collection");
  await choose(user, "New Order");
  await user.click(await screen.findByRole("button", { name: /edit Order title$/u }));
  await user.clear(screen.getByRole("textbox", { name: "Order title" }));
  await user.keyboard("January haul{Enter}");
  await user.type(field("Shop"), "AmiAmi");
  await user.type(field("Shipping Fee"), "12.50");
  await user.type(field("Notes"), "Ships with the April box");
  await user.click(screen.getByRole("checkbox", { name: "Wishlist" }));
  await chooseList(user, "Display shelf");

  reloadAddPage(router);

  await button("Create order with 1");
  expect(chosen()).toBe("New Order");
  expect(screen.getByRole("button", { name: /edit Order title$/u }).textContent).toBe(
    "January haul",
  );
  expect(field("Shop").value).toBe("AmiAmi");
  expect(field("Shipping Fee").value).toBe("$12.50");
  expect(field("Notes").value).toBe("Ships with the April box");
  expect(screen.getByRole("checkbox", { name: "Wishlist" }).getAttribute("aria-checked")).toBe(
    "true",
  );
  expect(await button("Display shelf")).toBeDefined();
});

test("arriving by a link goes where the link says, and keeps what was typed", async () => {
  const user = userEvent.setup();
  openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await button("Create order with 1");
  await user.type(field("Shop"), "AmiAmi");
  await user.click(screen.getByRole("checkbox", { name: "Wishlist" }));
  cleanup();

  openAddPage(`/add?item=${OTHER_ID}&to=collection`);
  await button("Add 2 to collection");
  expect(screen.getByRole("checkbox", { name: "Wishlist" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  cleanup();

  openAddPage("/add?to=order-new");
  await button("Create order with 2");
  expect(field("Shop").value).toBe("AmiAmi");
});

test("a reload after a commit, or after the last row is removed, starts clean", async () => {
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}`);
  await choose(user, "New Order");
  await user.type(field("Shop"), "AmiAmi");
  await user.click(await button("Create order with 1"));
  await screen.findByText("Created order");
  reloadAddPage(router);
  await screen.findByText("No items yet");
  cleanup();

  const next = openAddPage(`/add?item=${ITEM_ID}`);
  await button("Choose where these go");
  await choose(user, "New Order");
  expect(field("Shop").value).toBe("");
  await user.type(field("Shop"), "Mandarake");
  await user.click(await button("Remove Hatsune Miku"));
  reloadAddPage(next);
  await screen.findByText("No items yet");
  cleanup();

  openAddPage(`/add?item=${ITEM_ID}`);
  await button("Choose where these go");
});

test("a failed commit keeps the form through a reload", async () => {
  server.commitAnswer = async () => refused(503, "down");
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await button("Create order with 1");
  await user.type(field("Shop"), "AmiAmi");
  await user.click(await button("Create order with 1"));
  await screen.findByText("Failed to add the items");

  reloadAddPage(router);

  await button("Create order with 1");
  expect(field("Shop").value).toBe("AmiAmi");
});

test("a new Order whose answer was lost to a reload is sent again as the same commit", async () => {
  const { commitAnswer } = server;
  server.commitAnswer = () => new Promise(() => {});
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await button("Create order with 1");
  await user.type(field("Shop"), "AmiAmi");
  await user.click(await button("Create order with 1"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  server.commitAnswer = commitAnswer;

  reloadAddPage(router);
  await user.click(await button("Create order with 1"));

  await screen.findByText("Created order");
  const [lost, retried] = server.commits;
  expect(retried).toEqual(lost);
});

test("a commit that answers after the user left takes its rows and form with it", async () => {
  let answer = () => {};
  const { commitAnswer } = server;
  server.commitAnswer = async (body) => {
    await new Promise<void>((resolve) => {
      answer = resolve;
    });
    return commitAnswer(body);
  };
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await user.click(await button("Create order with 1"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  await router.navigate({ to: "/orders" });
  await screen.findByRole("heading", { name: "/orders" });

  answer();
  await screen.findByText("Created order");
  await router.navigate({ to: "/add" });

  await screen.findByText("No items yet");
});

test("a kept Order that is gone asks for another, and a kept List that is gone is dropped", async () => {
  server.orders.set("spring000001", "Spring order");
  server.lists.push(
    { id: "shelf0000001", title: "Display shelf" },
    { id: "gone00000001", title: "Old shelf" },
  );
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order:spring000001`);
  await button("Add 1 to order");
  await chooseList(user, "Display shelf");
  await user.click(await button("Display shelf"));
  await user.click(await screen.findByRole("checkbox", { name: "Old shelf" }));
  await user.keyboard("{Escape}");
  await button("2 Lists");
  server.orders.clear();
  server.orders.set("summer000001", "Summer order");
  server.lists.pop();

  reloadAddPage(router);

  const blocked = await button("Choose an Order");
  expect(blocked.hasAttribute("disabled")).toBe(true);
  await button("Display shelf");
  await user.click(screen.getByRole("combobox", { name: "Order" }));
  await user.click(await screen.findByRole("option", { name: "Summer order" }));
  await user.click(await button("Add 1 to order"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  expect(server.commits[0]?.listIds).toEqual(["shelf0000001"]);
});

test("a pick of an Item the draft kept makes no second row", async () => {
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await button("Create order with 1");
  await user.type(field("Shop"), "AmiAmi");
  server.uploadAnswer = async (mfcItemId) => ({
    data: { saved: "refreshed", itemId: ITEM_ID, mfcItemId, selections: { moved: 0, cleared: 0 } },
    error: null,
  });
  loadExtension({ picks: [fakePick(98_777, "Hatsune Miku")] });

  reloadAddPage(router);

  await waitFor(() => expect(server.uploads).toEqual([98_777]));
  await button("Create order with 1");
  expect(screen.getAllByRole("checkbox", { name: "Select Hatsune Miku" })).toHaveLength(1);
  expect(field("Shop").value).toBe("AmiAmi");
});
