import { describe, expect, test } from "bun:test";
import { collectionQuerySchema } from "./collection/model";
import { ordersQuerySchema } from "./orders/model";

describe.each([
  ["orders", ordersQuerySchema],
  ["collection", collectionQuerySchema],
])("%s list query", (_, schema) => {
  test("sorts by newest first when the query omits the sort", () => {
    expect(schema.parse({})).toMatchObject({ sort: "createdAt", order: "desc" });
  });

  test("reads the sort from the query string", () => {
    expect(schema.parse({ sort: "shop", order: "asc" })).toMatchObject({
      sort: "shop",
      order: "asc",
    });
  });

  test.each([{ sort: "nope" }, { order: "up" }])("rejects %o", (query) => {
    expect(schema.safeParse(query).success).toBe(false);
  });
});
