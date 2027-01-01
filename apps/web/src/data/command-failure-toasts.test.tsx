import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Panic } from "better-result";
import type { Result } from "better-result";
import type { ReactNode } from "react";
import { answerFetch } from "../../test/fetch";
import { order } from "../../test/order";

const realOrders = await import("@/queries/orders");
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  updateOrderStatus: async () => {
    throw new TypeError("cannot read properties of undefined (reading 'status')");
  },
}));

const { toast } = await import("@/components/ui/toast");
const { defineCommand, useResourceMutation } = await import("./client");
const { call } = await import("./api");
const { updateKanbanOrderStatusCommand } = await import("./resources/dashboard");
const { createListCommand } = await import("./resources/lists");
const { deleteOrdersCommand, splitOrdersCommand } = await import("./resources/orders");
const { restoreTrashCommand } = await import("./resources/trash");
const { useMoveListsMutation } = await import("@/hooks/use-lists");

const requests: string[] = [];

afterEach(() => {
  mock.restore();
  requests.length = 0;
});

function answerWith(respond: () => Response) {
  answerFetch(async (request) => {
    requests.push(`${request.method} ${request.url}`);
    return respond();
  });
}

function wrapperFor(queryClient: QueryClient) {
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

async function lastToastAfter<Outcome>(write: () => Promise<Outcome>) {
  const added = spyOn(toast, "add");
  await act(async () => {
    await write();
  });
  const [options] = added.mock.calls.at(-1) ?? [];
  return options;
}

test("a move against a list the page no longer holds says the order was not saved and sends nothing", async () => {
  answerWith(() => Response.json(null));
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useMoveListsMutation(), {
    wrapper: wrapperFor(queryClient),
  });

  const options = await lastToastAfter(() =>
    result.current.move({ movedIds: ["l1"], anchorId: null, placement: "before" }),
  );

  expect(options).toEqual({ type: "error", title: "Couldn't save List order" });
  expect(requests.filter((request) => request.startsWith("PATCH"))).toEqual([]);
});

test.each([
  [
    "words its failures",
    {
      failureToast: (_input: null, failure: Error | null) => ({
        title: "Failed to save",
        ...(failure && { description: failure.message }),
      }),
    },
  ],
  ["words none", { failureToast: () => ({ title: "Failed to save" }) }],
] as const)(
  "a defect in a write whose command %s shows the safe text under its title, never its message",
  async (_name, wording) => {
    const command = defineCommand({
      invalidates: ["wishlist"],
      persist: async (_input: null): Promise<Result<null, Error>> => {
        throw new TypeError("cannot read properties of undefined (reading 'items')");
      },
      ...wording,
    });
    const error = spyOn(console, "error").mockImplementation(() => {});
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useResourceMutation(command), {
      wrapper: wrapperFor(queryClient),
    });

    expect(await lastToastAfter(() => result.current.run(null))).toEqual({
      type: "error",
      title: "Failed to save",
      description: "Reload the page and try again",
    });
    expect(error).toHaveBeenCalledTimes(1);
  },
);

test("a defect while a write's answer is read shows the safe text under its title, never its message", async () => {
  const command = defineCommand({
    invalidates: ["wishlist"],
    persist: (_input: null) =>
      call(Promise.reject(new Panic({ message: "the answer reader lost its schema" })), {
        fallback: "Failed to save",
      }),
    failureToast: (_input, failure) => ({
      title: "Failed to save",
      ...(failure && { description: failure.message }),
    }),
  });
  const error = spyOn(console, "error").mockImplementation(() => {});
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(command), {
    wrapper: wrapperFor(queryClient),
  });

  expect(await lastToastAfter(() => result.current.run(null))).toEqual({
    type: "error",
    title: "Failed to save",
    description: "Reload the page and try again",
  });
  expect(error).toHaveBeenCalledTimes(1);
});

test("a defect in a Kanban status write shows what failed and the safe text, never its message", async () => {
  const error = spyOn(console, "error").mockImplementation(() => {});
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(updateKanbanOrderStatusCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() =>
      result.current.run({ orderId: "od-alpha", status: "Shipped", above: [], beside: null }),
    ),
  ).toEqual({
    type: "error",
    title: "Couldn't update Order status",
    description: "Reload the page and try again",
  });
  expect(error).toHaveBeenCalledTimes(1);
});

test.each([
  [
    "a full account",
    409,
    "Limit is 1,000 Lists. Delete one first.",
    "Limit is 1,000 Lists. Delete one first.",
  ],
  [
    "too many Lists in an hour",
    429,
    "Rate limit exceeded, try again in 1800 seconds",
    "Too many Lists this hour. Try again later.",
  ],
])("a new List refused for %s says why", async (_name, status, text, description) => {
  answerWith(() => new Response(text, { status }));
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(createListCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() => result.current.run({ title: "Grails", description: "" })),
  ).toEqual({ type: "error", title: "Couldn't create List", description });
});

test("a new List refused by a server that failed says only what failed", async () => {
  answerWith(() => new Response("Failed to create list", { status: 500 }));
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(createListCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() => result.current.run({ title: "Grails", description: "" })),
  ).toEqual({ type: "error", title: "Couldn't create List" });
});

test("a move to a new Order refused for too many in an hour says why", async () => {
  answerWith(() => new Response("Rate limit exceeded, try again in 1800 seconds", { status: 429 }));
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(splitOrdersCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() =>
      result.current.run({ values: order, collectionIds: new Set(["c-1"]) }),
    ),
  ).toEqual({
    type: "error",
    title: "Couldn't move to new Order",
    description: "Too many Orders this hour. Try again later.",
  });
});

test("a delete of Orders refused for too many items says why", async () => {
  answerWith(
    () => new Response("Over 5,000 items. Delete fewer, or remove items first.", { status: 409 }),
  );
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(deleteOrdersCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() => result.current.run({ orderIds: new Set(["order-1"]) })),
  ).toEqual({
    type: "error",
    title: "Couldn't delete Order",
    description: "Over 5,000 items. Delete fewer, or remove items first.",
  });
});

test("a restore refused for too many in an hour says why", async () => {
  answerWith(() => new Response("Rate limit exceeded, try again in 1800 seconds", { status: 429 }));
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useResourceMutation(restoreTrashCommand), {
    wrapper: wrapperFor(queryClient),
  });

  expect(
    await lastToastAfter(() =>
      result.current.run({
        body: { batchId: crypto.randomUUID() },
        title: "Restored",
        describe: () => "",
      }),
    ),
  ).toEqual({
    type: "error",
    title: "Couldn't restore",
    description: "Hourly limit reached. Try again later.",
  });
});
