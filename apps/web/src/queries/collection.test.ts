import { expect, test } from "bun:test";
import { answerFetch } from "../../test/fetch";

const requested: URL[] = [];
answerFetch(async ({ url }) => {
  requested.push(new URL(url));
  return Response.json({ ids: [], head: [] });
});

const { getCollectionIds, getCollectionRows } = await import("./collection");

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
