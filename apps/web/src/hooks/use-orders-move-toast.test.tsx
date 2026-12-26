import { afterEach, expect, spyOn, test } from "bun:test";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import { useOrdersMutations } from "./use-orders";

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function answerMoveWith(status: number, body: string, type = "text/plain") {
  globalThis.fetch = Object.assign(
    async () => new Response(body, { status, headers: { "content-type": type } }),
    { preconnect: realFetch.preconnect },
  );
}

async function moveAndReadToast() {
  const added = spyOn(toast, "add");
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { result } = renderHook(() => useOrdersMutations(), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  await act(() =>
    result.current
      .handleMoveItem("order-2", new Set(["c-1"]), new Set(["order-1"]))
      .catch(() => {}),
  );
  await waitFor(() => expect(added).toHaveBeenCalled());
  const [options] = added.mock.calls.at(-1) ?? [];
  added.mockRestore();
  return options;
}

test("a rejected move shows the server's message", async () => {
  answerMoveWith(404, "Order items not found");

  expect(await moveAndReadToast()).toMatchObject({ type: "error", title: "Order items not found" });
});

test("a failed move keeps the retry advice", async () => {
  answerMoveWith(500, "Failed to move items");

  expect(await moveAndReadToast()).toMatchObject({
    type: "error",
    title: "Failed to move items. Please try again.",
  });
});

test.each([
  ["JSON", '{"code":"GONE"}', "application/json"],
  ["nothing", "", "text/plain"],
])("a move refused with %s keeps the retry advice", async (_case, body, type) => {
  answerMoveWith(404, body, type);

  expect(await moveAndReadToast()).toMatchObject({
    type: "error",
    title: "Failed to move items. Please try again.",
  });
});
