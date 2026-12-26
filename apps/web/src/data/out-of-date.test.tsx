import { expect, test } from "bun:test";
import { InfiniteQueryObserver, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useOutOfDateReads } from "./out-of-date";

function openPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(useOutOfDateReads, {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  // The cache tells the page of a change in a later task.
  const stateNow = async () => {
    await act(() => Bun.sleep(1));
    return result.current.state;
  };
  return { queryClient, stateNow };
}

const fail = () => Promise.reject(new Error("The server is down"));

test("a failed read of a page nobody is looking at is not out of date", async () => {
  const { queryClient, stateNow } = openPage();
  queryClient.setQueryData(["calendar"], {});

  await act(() => queryClient.prefetchQuery({ queryKey: ["calendar"], queryFn: fail }));

  expect(queryClient.getQueryState(["calendar"])?.status).toBe("error");
  expect(await stateNow()).toBe("none");
});

test("a failed next page is not out of date, and a failed read of the pages on screen is", async () => {
  const { queryClient, stateNow } = openPage();
  let read = () => Promise.resolve(["Alpha"]);
  const list = new InfiniteQueryObserver(queryClient, {
    queryKey: ["orders", "list"],
    queryFn: () => read(),
    initialPageParam: 0,
    getNextPageParam: () => 1,
  });
  const leave = list.subscribe(() => {});
  await act(() => list.refetch());

  read = fail;
  await act(() => list.fetchNextPage());
  expect(list.getCurrentResult().isFetchNextPageError).toBe(true);
  expect(await stateNow()).toBe("none");

  await act(() => list.refetch());
  expect(await stateNow()).toBe("failed");
  leave();
});
