import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { parseJson } from "@myakiba/utils/parse-json";
import * as z from "zod";
import { answerFetch } from "../../test/fetch";
import { runWrite } from "./client";
import { assignToNewOrderCommand } from "./resources/collection";
import { createListCommand, createListQuietlyCommand } from "./resources/lists";
import { splitOrdersCommand } from "./resources/orders";
import { deleteLists } from "@/queries/lists";
import {
  deleteOrderItem,
  deleteOrderItems,
  deleteOrders,
  mergeOrders,
  moveItem,
} from "@/queries/orders";

const newOrder = {
  status: "Ordered",
  paid: false,
  title: "Combined shipment",
  shop: "HLJ",
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
} as const;

const client = new QueryClient();
const list = (title: string) => ({ title, description: "" });
const moved = (id: string) => ({ values: newOrder, collectionIds: new Set([id]) });

const creates = {
  "a List": (name: string) => runWrite(client, createListCommand, list(name)),
  "a List from the Add to Lists dialog": (name: string) =>
    runWrite(client, createListQuietlyCommand, list(name)),
  "a new Order on the Orders page": (name: string) =>
    runWrite(client, splitOrdersCommand, moved(name)),
  "a new Order on the Collection page": (name: string) =>
    runWrite(client, assignToNewOrderCommand, moved(name)),
};

const saved = () => Response.json({ id: "list-1" });
const lost = () => Promise.reject(new TypeError("Failed to fetch"));

function serve(...answers: readonly (() => Response | Promise<Response>)[]) {
  const commitIds: string[] = [];
  answerFetch(async (request) => {
    const text = await request.text();
    const sent = parseJson(z.object({ commitId: z.string() }), text);
    if (sent.isOk()) commitIds.push(sent.value.commitId);
    return (answers[commitIds.length - 1] ?? saved)();
  });
  return commitIds;
}

afterEach(() => {
  setSystemTime();
});

describe.each(Object.entries(creates))("%s", (_name, create) => {
  test("sent by two clicks in one tick goes out under one commit id", async () => {
    const commitIds = serve();

    const both = await Promise.all([create("double"), create("double")]);

    expect(both.map((answer) => answer.isOk())).toEqual([true, true]);
    expect(commitIds).toEqual([expect.any(String), commitIds[0]]);
  });

  test.each([
    ["lost", lost],
    ["a 502 of the proxy", () => new Response("Bad Gateway", { status: 502 })],
    ["a refusal", () => new Response("Too many requests", { status: 429 })],
  ])("keeps its commit id for a retry when the answer was %s", async (_answer, answer) => {
    const commitIds = serve(answer);

    await create("retried");
    await create("retried");

    expect(commitIds).toEqual([expect.any(String), commitIds[0]]);
  });

  test("keeps its commit id when a retry of a lost answer is refused", async () => {
    const commitIds = serve(lost, () => new Response("Unauthorized", { status: 401 }));

    await create("signed out");
    await create("signed out");
    await create("signed out");

    expect(new Set(commitIds).size).toBe(1);
  });

  test("made again after it was saved is a new one", async () => {
    const commitIds = serve();

    await create("again");
    await create("again");

    expect(new Set(commitIds).size).toBe(2);
  });

  test("with other choices is a new one while the first waits", async () => {
    const commitIds = serve();

    await Promise.all([create("one"), create("other")]);

    expect(new Set(commitIds).size).toBe(2);
  });

  test("keeps its commit id however late the retry is, so the server decides", async () => {
    const commitIds = serve(lost);

    await create("late");
    setSystemTime(Date.now() + 9.5 * 60 * 1000);
    await create("late");

    expect(new Set(commitIds).size).toBe(1);
  });
});

const ids = new Set(["id-1"]);

test.each([
  ["a List", creates["a List"], () => deleteLists(["id-1"])],
  ["a new Order", creates["a new Order on the Orders page"], () => deleteOrders(ids)],
  ["a new Order", creates["a new Order on the Orders page"], () => deleteOrderItems(ids)],
  ["a new Order", creates["a new Order on the Orders page"], () => deleteOrderItem("id-1", "id-2")],
  ["a new Order", creates["a new Order on the Orders page"], () => moveItem("id-1", ids)],
  ["a new Order", creates["a new Order on the Orders page"], () => mergeOrders(newOrder, ids)],
])(
  "%s whose answer was lost is a new one after what it made was taken away",
  async (_name, create, takeAway) => {
    const commitIds = serve(lost);

    await create("found");
    await takeAway();
    await create("found");

    expect(new Set(commitIds).size).toBe(2);
  },
);
