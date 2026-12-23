import { afterAll, expect, test } from "bun:test";

const realFetch = globalThis.fetch;
const requested: URL[] = [];
globalThis.fetch = Object.assign(
  async (input: string | URL | Request) => {
    requested.push(new URL(input instanceof Request ? input.url : input));
    return Response.json({ ids: [], head: [] });
  },
  { preconnect: realFetch.preconnect },
);

const { getCollectionIds, getCollectionRows } = await import("./collection");

afterAll(() => {
  globalThis.fetch = realFetch;
});

test("a list by ids asks the server for only those Collection Items", async () => {
  requested.length = 0;
  await getCollectionIds({ ids: ["collection1", "collection2"] });
  await getCollectionRows(["collection1", "collection2"]);

  expect(
    requested.map(({ pathname, searchParams }) => [pathname, searchParams.getAll("ids")]),
  ).toEqual([
    ["/api/collection/ids", ["collection1", "collection2"]],
    ["/api/collection/rows", ["collection1", "collection2"]],
  ]);
});
