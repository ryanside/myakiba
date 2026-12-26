import { afterEach, expect, test } from "bun:test";
import { act, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast, Toaster } from "@/components/ui/toast";
import { runWrite, useResourceMutation, useRootedInfiniteRead } from "@/data/client";
import { deleteListsCommand } from "@/data/resources/lists";
import { useResetServerData } from "@/data/resources/session";
import { restoreTrashCommand, trash } from "@/data/resources/trash";
import { forgetDeletions } from "@/data/undo";
import { stubFetch } from "../../test/app-route";
import { ALL_BACK, movedToTrash } from "../../test/deleted";

afterEach(() => {
  act(() => {
    forgetDeletions();
    toast.close();
  });
});

const settled = () => act(() => Bun.sleep(50));
const trashOf = (...titles: string[]) => ({
  items: titles.map((title) => ({ id: title, title })),
  totalCount: titles.length,
});
const cached = (...titles: string[]) => ({ pageParams: [0], pages: [trashOf(...titles)] });
const restoreAlice = { body: { ids: ["Alice"] }, title: "Restored", describe: () => "Alice" };

function inClient(client: QueryClient) {
  return function Wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}
const readTrash = (client: QueryClient) =>
  renderHook(() => useRootedInfiniteRead(trash.list), { wrapper: inClient(client) });

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

test.each([
  ["saved", () => Response.json(ALL_BACK)],
  ["failed", () => new Response("Not found", { status: 404 })],
])(
  "a write that %s after its account went away says and changes nothing",
  async (_how, answerOf) => {
    const answer = Promise.withResolvers<Response>();
    let reads = 0;
    let heard = 0;
    stubFetch((request) => {
      if (request.method !== "GET") return answer.promise;
      reads += 1;
      return Response.json(trashOf("Bob"));
    });
    const queryClient = newClient();
    render(<Toaster />);
    const reset = renderHook(useResetServerData, { wrapper: inClient(queryClient) });
    queryClient.setQueryData(["trash"], cached("Alice"));
    readTrash(queryClient);
    const saving = runWrite(queryClient, restoreTrashCommand, restoreAlice, {
      onSaved: () => {
        heard += 1;
      },
    });
    await settled();

    await act(() => reset.result.current());
    expect(queryClient.getQueryData<unknown>(["trash"])).toEqual(cached("Bob"));
    const before = reads;
    answer.resolve(answerOf());
    await saving;
    await settled();

    expect(queryClient.getQueryData<unknown>(["trash"])).toEqual(cached("Bob"));
    expect({ heard, read: reads - before }).toEqual({ heard: 0, read: 0 });
    expect(document.querySelector("[data-slot='toast']")).toBeNull();
  },
);

test.each([
  ["ends", () => {}],
  [
    "fails",
    () => {
      throw new Error("the page is gone");
    },
  ],
])(
  "a write whose own feedback %s after its account went away says and changes nothing more",
  async (_how, end) => {
    let reads = 0;
    stubFetch((request) => {
      if (request.method !== "GET") return Response.json(ALL_BACK);
      reads += 1;
      return Response.json(trashOf("Bob"));
    });
    const queryClient = newClient();
    render(<Toaster />);
    const reset = renderHook(useResetServerData, { wrapper: inClient(queryClient) });
    readTrash(queryClient);
    await settled();
    const feedback = Promise.withResolvers<null>();
    const saving = runWrite(queryClient, restoreTrashCommand, restoreAlice, {
      onSaved: async () => {
        await feedback.promise;
        end();
      },
    });
    await settled();

    await act(async () => {
      toast.close();
      await reset.result.current();
    });
    await settled();
    const before = reads;
    feedback.resolve(null);
    const saved = await saving;
    await settled();

    expect(saved.isErr()).toBe(true);
    expect(reads - before).toBe(0);
    expect(document.querySelector("[data-slot='toast']")).toBeNull();
  },
);

test("a first read that started before a restore cannot land after it", async () => {
  const stale = Promise.withResolvers<Response>();
  let reads = 0;
  stubFetch((request) => {
    if (request.method !== "GET") return Response.json(ALL_BACK);
    reads += 1;
    return reads === 1 ? stale.promise : Response.json(trashOf());
  });
  const queryClient = newClient();
  readTrash(queryClient);
  await runWrite(queryClient, restoreTrashCommand, {
    ...restoreAlice,
    body: { batchId: crypto.randomUUID() },
  });
  await settled();
  stale.resolve(Response.json(trashOf("Alice")));
  await settled();

  expect(queryClient.getQueryData<unknown>(["trash"])).toEqual(cached());
});

test("a delete sent from two places goes out once, and each place then does its own part", async () => {
  const answer = Promise.withResolvers<Response>();
  let deletes = 0;
  stubFetch(() => {
    deletes += 1;
    return answer.promise;
  });
  const left: string[] = [];
  function Place({ name }: { readonly name: string }) {
    const { run, isPending } = useResourceMutation(deleteListsCommand, {
      onSaved: () => {
        left.push(name);
      },
    });
    return (
      <button type="button" disabled={isPending} onClick={() => run(["list-1"])}>
        {name}
      </button>
    );
  }
  render(
    <QueryClientProvider client={newClient()}>
      <Place name="menu" />
      <Place name="page" />
    </QueryClientProvider>,
  );
  const page = screen.getByRole("button", { name: "page" });
  act(() => {
    screen.getByRole("button", { name: "menu" }).click();
    page.click();
    page.click();
  });
  await settled();
  expect(page).toMatchObject({ disabled: true });

  await act(async () => answer.resolve(Response.json(movedToTrash(1, "Miku"))));
  await settled();
  expect({ deletes, left }).toEqual({ deletes: 1, left: ["menu", "page"] });
  expect(page).toMatchObject({ disabled: false });
});
