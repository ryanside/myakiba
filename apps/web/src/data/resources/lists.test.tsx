import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Command } from "../client";
import { movedToTrash } from "../../../test/deleted";

const saved = async () => ({ data: { id: "list-1" }, error: null });
const removed = async () => ({ data: movedToTrash(1, "Grails"), error: null });
await mock.module("@/lib/treaty-client", () => ({
  app: { api: { lists: Object.assign(() => ({ put: saved }), { post: saved, delete: removed }) } },
}));

const { useResourceMutation } = await import("../client");
const { createListCommand, createListQuietlyCommand, deleteListsCommand, updateListCommand } =
  await import("./lists");

afterEach(cleanup);

const PALETTE_SEARCH = ["app-command", "search", "grails"];

async function paletteSearchIsStaleAfter<Input, Output, Failure extends Error>(
  command: Command<Input, Output, Failure>,
  input: NoInfer<Input>,
): Promise<boolean | undefined> {
  const queryClient = new QueryClient();
  queryClient.setQueryData(PALETTE_SEARCH, {});
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useResourceMutation(command), { wrapper });

  await act(async () => {
    await result.current.run(input);
  });

  return queryClient.getQueryState(PALETTE_SEARCH)?.isInvalidated;
}

const list = { title: "Grails", description: "" };

test("creating a List marks the command palette's search stale", async () => {
  expect(await paletteSearchIsStaleAfter(createListCommand, list)).toBe(true);
  expect(await paletteSearchIsStaleAfter(createListQuietlyCommand, list)).toBe(true);
});

test("renaming a List marks the command palette's search stale", async () => {
  expect(await paletteSearchIsStaleAfter(updateListCommand, { listId: "list-1", ...list })).toBe(
    true,
  );
});

test("deleting a List marks the command palette's search stale", async () => {
  expect(await paletteSearchIsStaleAfter(deleteListsCommand, ["list-1"])).toBe(true);
});
