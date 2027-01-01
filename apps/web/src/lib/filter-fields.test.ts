import { expect, test } from "bun:test";
import { COLLECTION_FILTERS } from "@/components/collection/collection-filters";
import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import { filterTitle } from "./filter-chips";
import { keysOf } from "./filter-fields";
import { titleOf } from "./filter-search";

test.each([
  ["Orders", ORDERS_FILTERS],
  ["Collection", COLLECTION_FILTERS],
])("each %s field has its own title and filters, and one title for all of them", (_page, page) => {
  const fields = page.fieldGroups.flat();
  const keys = fields.flatMap(keysOf);

  expect(new Set(fields.map(titleOf)).size).toBe(fields.length);
  expect(new Set(keys).size).toBe(keys.length);
  for (const field of fields)
    expect(new Set(keysOf(field).map(filterTitle))).toEqual(new Set([titleOf(field)]));
});
