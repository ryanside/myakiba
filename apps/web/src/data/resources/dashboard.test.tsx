import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import { useResourceMutation } from "../client";
import type { Saving } from "../client";
import {
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
} from "./dashboard";

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function answerWith(respond: (...request: Parameters<typeof fetch>) => Promise<Response>) {
  globalThis.fetch = Object.assign(respond, { preconnect: realFetch.preconnect });
}

async function runAndReadToasts<Input>(
  useWrite: () => { readonly run: (input: Input) => Saving },
  input: Input,
) {
  const added = spyOn(toast, "add");
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { result } = renderHook(useWrite, {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  await act(() => result.current.run(input));
  const toasts = added.mock.calls.map(([options]) => options);
  added.mockRestore();
  return toasts;
}

const moveCardAndReadToast = () =>
  runAndReadToasts(() => useResourceMutation(updateKanbanOrderStatusCommand), {
    orderId: "od-alpha",
    status: "Shipped",
    above: [],
    beside: null,
  });

const RETRY_ADVICE = { type: "error", title: "Failed to update order status. Please try again." };

describe("a failed kanban status write", () => {
  test("shows retry advice when the server answers 500 with a JSON body", async () => {
    answerWith(async () => Response.json({ message: "lane forced failure" }, { status: 500 }));

    expect(await moveCardAndReadToast()).toEqual([RETRY_ADVICE]);
  });

  test("shows retry advice when the server cannot be reached", async () => {
    answerWith(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(await moveCardAndReadToast()).toEqual([RETRY_ADVICE]);
  });

  test("shows the server's message when the order no longer exists", async () => {
    answerWith(
      async () =>
        new Response("Order not found", {
          status: 404,
          headers: { "content-type": "text/plain" },
        }),
    );

    expect(await moveCardAndReadToast()).toEqual([{ type: "error", title: "Order not found" }]);
  });

  test("shows retry advice when the server answers 400 with a blank body", async () => {
    answerWith(async () => new Response(" \n\t ", { status: 400 }));

    expect(await moveCardAndReadToast()).toEqual([RETRY_ADVICE]);
  });

  test("shows retry advice when the server answers 400 with only zero-width spaces", async () => {
    answerWith(async () => new Response("\u200B\u200B", { status: 400 }));

    expect(await moveCardAndReadToast()).toEqual([RETRY_ADVICE]);
  });
});

describe("a kanban Paid write", () => {
  const markPaid = (paid: boolean) =>
    runAndReadToasts(() => useResourceMutation(updateKanbanOrderPaidCommand), {
      orderId: "od-alpha",
      paid,
    });

  test("sets Paid on the Order and every Order Item through an Order fill", async () => {
    const sent: { path: string; method: string; body: unknown }[] = [];
    answerWith(async (...args: Parameters<typeof fetch>) => {
      const request = new Request(...args);
      sent.push({
        path: new URL(request.url).pathname,
        method: request.method,
        body: await request.json(),
      });
      return Response.json("Order updated successfully");
    });

    expect(await markPaid(true)).toEqual([]);
    expect(sent).toEqual([
      {
        path: "/api/orders/fill",
        method: "PUT",
        body: { orderIds: ["od-alpha"], fill: { field: "paid", value: true } },
      },
    ]);
  });

  test("shows retry advice when the server answers 500", async () => {
    answerWith(async () => Response.json({ message: "lane forced failure" }, { status: 500 }));

    expect(await markPaid(false)).toEqual([
      { type: "error", title: "Failed to update Paid. Please try again." },
    ]);
  });
});

describe("a failed kanban date write", () => {
  const changeDateAndReadToast = () =>
    runAndReadToasts(() => useResourceMutation(updateKanbanOrderDateCommand), {
      orderId: "od-alpha",
      change: { field: "orderDate", date: "2026-11-05" },
    });

  test("describes the failure when the server cannot be reached", async () => {
    answerWith(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(await changeDateAndReadToast()).toEqual([
      { type: "error", title: "Failed to update date", description: "Failed to update order date" },
    ]);
  });

  test("describes the failure when the server answers 503", async () => {
    answerWith(async () => new Response("Internal failure", { status: 503 }));

    expect(await changeDateAndReadToast()).toEqual([
      { type: "error", title: "Failed to update date", description: "Failed to update order date" },
    ]);
  });

  test("shows the server's message when the order no longer exists", async () => {
    answerWith(async () => new Response("Order not found", { status: 404 }));

    expect(await changeDateAndReadToast()).toEqual([
      { type: "error", title: "Failed to update date", description: "Order not found" },
    ]);
  });
});
