import { afterEach, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import { batchedLoad, dropIds } from "./ordered-list";

type Row = { readonly id: string };

const queryClient = new QueryClient();
afterEach(() => queryClient.clear());

function rowsServer(missing: readonly string[] = []) {
  const requests: string[][] = [];
  const load = batchedLoad<Row, string>({
    load: async (ids) => {
      requests.push([...ids]);
      return ids.includes("fails")
        ? Result.err("server down")
        : Result.ok(ids.filter((id) => !missing.includes(id)).map((id) => ({ id })));
    },
    idOf: (row) => row.id,
    gone: () => "gone",
  });
  return { load, requests };
}

test("rows asked for together load in requests of at most 100 ids, each answered with its own row", async () => {
  const { load, requests } = rowsServer();
  const ids = Array.from({ length: 130 }, (_, index) => `row-${index}`);

  const loaded = await Promise.all(ids.map((id) => load(id)));

  expect(requests.map((asked) => asked.length)).toEqual([100, 30]);
  expect(loaded.map((row) => row.unwrap("a row failed").id)).toEqual(ids);

  await load("row-later");
  expect(requests).toHaveLength(3);
});

test("a row the server leaves out fails alone, and a failed request fails each of its rows", async () => {
  const { load } = rowsServer(["row-gone"]);

  const [kept, gone] = await Promise.all([load("row-kept"), load("row-gone")]);
  expect(kept).toEqual(Result.ok({ id: "row-kept" }));
  expect(gone).toEqual(Result.err("gone"));

  const failed = await Promise.all([load("fails"), load("row-with-it")]);
  expect(failed).toEqual([Result.err("server down"), Result.err("server down")]);
});

test("dropped ids leave every list that holds them, and the rollback puts them back in place", async () => {
  const all = { ids: ["a", "b", "c"], totalCount: 3 };
  const filtered = { ids: ["b"], totalCount: 1 };
  queryClient.setQueryData(["orders", "ids", {}], all);
  queryClient.setQueryData(["orders", "ids", { search: "b" }], filtered);
  const lists = () =>
    queryClient.getQueriesData({ queryKey: ["orders", "ids"] }).map(([, list]) => list);

  const restore = await dropIds(queryClient, ["orders", "ids"], new Set(["b", "elsewhere"]));
  expect(lists()).toMatchObject([
    { ids: ["a", "c"], totalCount: 2 },
    { ids: [], totalCount: 0 },
  ]);

  restore();
  expect(lists()).toMatchObject([all, filtered]);
});
