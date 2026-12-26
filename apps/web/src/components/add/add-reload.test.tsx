import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { forgetAccountStorage } from "@/lib/account-storage";
import { fakePick } from "../../../test/fake-extension";
import {
  draftItemIds,
  item,
  loadExtension,
  openAddPage,
  refused,
  reloadAddPage,
  resetServer,
  seedDraft,
  seedItems,
  server,
  signInElsewhere,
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

function holdAnswer(settle = server.commitAnswer) {
  const held = Promise.withResolvers<null>();
  server.commitAnswer = async (body) => {
    await held.promise;
    return settle(body);
  };
  return () => held.resolve(null);
}

const isHeld = (element: HTMLElement) => element.closest("[inert]") !== null;

async function leaveDuringCommit(user: User, router: ReturnType<typeof openAddPage>) {
  await user.click(await button("Create order with 1"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  await router.navigate({ to: "/orders" });
  await screen.findByRole("heading", { name: "/orders" });
}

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

async function emptyBeforePicksAnswer(user: User) {
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await button("Create order with 1");
  await user.type(field("Shop"), "AmiAmi");
  const extension = loadExtension({ answersPicks: false }, { picksAnswerMs: 60_000 });
  const reloaded = reloadAddPage(router);
  await button("Create order with 1");
  expect(field("Shop").value).toBe("AmiAmi");
  await user.click(await button("Remove Hatsune Miku"));
  await screen.findByText("No items yet");
  return { extension, router: reloaded };
}

test("leaving after the last row is removed drops the form before the extension answers", async () => {
  const user = userEvent.setup();
  const { router } = await emptyBeforePicksAnswer(user);

  await router.navigate({ to: "/orders" });
  await screen.findByRole("heading", { name: "/orders" });
  await router.navigate({ to: "/add", search: { item: OTHER_ID, to: "order-new" } });

  await button("Create order with 1");
  expect(field("Shop").value).toBe("");
});

test("a reload after the last row is removed drops the form before the extension answers", async () => {
  const user = userEvent.setup();
  const { router } = await emptyBeforePicksAnswer(user);

  const reloaded = reloadAddPage(router);
  await screen.findByText("No items yet");
  await reloaded.navigate({ to: "/orders" });
  await screen.findByRole("heading", { name: "/orders" });
  await reloaded.navigate({ to: "/add", search: { item: OTHER_ID, to: "order-new" } });

  await button("Create order with 1");
  expect(field("Shop").value).toBe("");
});

test("a pick that arrives after the last row is removed keeps the form on screen", async () => {
  server.uploadAnswer = async (mfcItemId) => ({
    data: { saved: "created", itemId: OTHER_ID, mfcItemId },
    error: null,
  });
  const user = userEvent.setup();
  const { extension, router } = await emptyBeforePicksAnswer(user);
  const take = extension.posted.findLast(({ message }) => message.request.type === "take-picks");
  expect(take).toBeDefined();

  extension.emit(take?.message.requestId ?? null, {
    type: "picks",
    picks: [fakePick(112_233, "Rem")],
  });
  await button("Create order with 1");
  expect(field("Shop").value).toBe("AmiAmi");

  reloadAddPage(router);
  await button("Create order with 1");
  expect(field("Shop").value).toBe("AmiAmi");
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
  const answer = holdAnswer();
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await leaveDuringCommit(user, router);

  answer();
  await screen.findByText("Created order");
  await router.navigate({ to: "/add" });

  await screen.findByText("No items yet");
});

test("a page the user returns to during a commit waits for it, and its answer empties the page", async () => {
  const answer = holdAnswer();
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}`);
  await choose(user, "New Order");
  await user.type(field("Shop"), "AmiAmi");
  await leaveDuringCommit(user, router);

  await router.navigate({ to: "/add" });
  const create = await button("Loading");
  expect(create.getAttribute("aria-busy")).toBe("true");
  expect(isHeld(field("Shop"))).toBe(true);
  expect(isHeld(await button("Remove Hatsune Miku"))).toBe(true);
  await user.click(create);
  expect(server.commits).toHaveLength(1);

  answer();
  await screen.findByText("Created order");
  await screen.findByText("No items yet");
  expect(server.commits).toHaveLength(1);
  expect(draftItemIds()).toEqual([]);
  expect(sessionStorage.getItem("myakiba:account:add-form")).toBeNull();
});

test("a link opened during a commit keeps its own row and destination after the answer", async () => {
  const answer = holdAnswer();
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await leaveDuringCommit(user, router);

  await router.navigate({ to: "/add", search: { item: OTHER_ID, to: "collection" } });
  await button("Loading");
  answer();

  await button("Add 1 to collection");
  expect(draftItemIds()).toEqual([OTHER_ID]);
});

test("a commit that answers under another account leaves that account's draft alone", async () => {
  const answer = holdAnswer();
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await leaveDuringCommit(user, router);
  await signInElsewhere(router, { id: "other-collector" });
  await router.navigate({ to: "/add", search: { item: OTHER_ID, to: "order-new" } });
  await button("Create order with 1");
  await user.type(field("Shop"), "Mandarake");

  answer();
  await screen.findByText("Created order");

  reloadAddPage(router);
  await button("Create order with 1");
  expect(draftItemIds()).toEqual([OTHER_ID]);
  expect(field("Shop").value).toBe("Mandarake");
});

test("a commit that answers after the user left and signed out brings no row back", async () => {
  const answer = holdAnswer();
  const user = userEvent.setup();
  seedDraft([{ itemId: OTHER_ID, overrides: {}, selected: false }]);
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await leaveDuringCommit(user, router);
  forgetAccountStorage();

  answer();
  await screen.findByText("Created order");
  await router.navigate({ to: "/add" });

  await screen.findByText("No items yet");
});

test("a page the user returns to during a commit that fails can send it again", async () => {
  const { commitAnswer } = server;
  const answer = holdAnswer(async () => refused(503, "down"));
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  await leaveDuringCommit(user, router);
  await router.navigate({ to: "/add" });
  await button("Loading");

  answer();
  await screen.findByText("Failed to add the items");
  await waitFor(() => expect(isHeld(field("Shop"))).toBe(false));
  server.commitAnswer = commitAnswer;
  await user.click(await button("Create order with 1"));

  await screen.findByText("Created order");
  const [failed, retried] = server.commits;
  expect(retried).toEqual(failed);
});

test("a title is kept while it is typed, and Escape brings back the one before", async () => {
  const user = userEvent.setup();
  const router = openAddPage(`/add?item=${ITEM_ID}&to=order-new`);
  const title = () => screen.findByRole("button", { name: /edit Order title$/u });
  const reads = async (text: string) => {
    const shown = await title();
    expect(shown.textContent).toBe(text);
  };
  const type = async (text: string) => {
    await user.click(await title());
    await user.clear(screen.getByRole("textbox", { name: "Order title" }));
    await user.keyboard(text);
  };
  await button("Create order with 1");
  await type("January haul");

  reloadAddPage(router);
  await button("Create order with 1");
  await reads("January haul");

  await type("February haul{Escape}");
  await reads("January haul");
  reloadAddPage(router);
  await button("Create order with 1");
  await reads("January haul");

  await type("March haul{Enter}");
  await user.click(await button("Create order with 1"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  const { ownership } = server.commits[0] ?? {};
  expect(ownership?.order?.fields).toMatchObject({ title: "March haul" });
  expect(Object.keys(ownership?.order?.fields ?? {})).not.toContain("typedTitle");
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

test("a chosen Order that cannot be read stays chosen, says so, and loads on Retry", async () => {
  server.orders.set("spring000001", "Spring order");
  server.orderFailure = refused(500, "down");
  const user = userEvent.setup();
  openAddPage(`/add?item=${ITEM_ID}&to=order:spring000001`);
  await screen.findByText(/^Couldn't load this order\./u);
  const picker = () => screen.getByRole("combobox", { name: "Order" });
  expect(picker().textContent).toBe("Couldn't load the Order");

  server.orderFailure = null;
  await user.click(await button("Retry"));

  await waitFor(() => expect(picker().textContent).toBe("Spring order"));
  expect(screen.queryByText(/^Couldn't load this order\./u)).toBeNull();
  expect(document.activeElement).toBe(picker());
  await user.click(await button("Add 1 to order"));
  await waitFor(() => expect(server.commits).toHaveLength(1));
  expect(server.commits[0]?.ownership.order).toMatchObject({ orderId: "spring000001" });
});

test("the error for a chosen Order shows only while the rows go to that Order", async () => {
  server.orders.set("spring000001", "Spring order");
  server.orderFailure = refused(500, "down");
  const user = userEvent.setup();
  openAddPage(`/add?item=${ITEM_ID}&to=order:spring000001`);
  await button("Retry");

  await choose(user, "Collection");
  expect(screen.queryAllByRole("button", { name: "Retry" })).toHaveLength(0);

  await choose(user, "Existing Order");
  await button("Retry");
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
