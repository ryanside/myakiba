import { expect, test } from "bun:test";
import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import type { FieldOption } from "./filter-fields";
import { findFilters, matchRank } from "./filter-search";
import type { Found } from "./filter-search";

const SHOPS = ["AmiAmi", "Solaris Japan", "Mandarake", "Big Ami", "Salami"];

const textOf = (found: Found): string => {
  switch (found.kind) {
    case "field":
      return "a field";
    case "quick":
      return `quick ${found.option.label}`;
    case "option":
      return found.option.label;
    case "preset":
      return `${found.field.from} ${found.preset}`;
  }
};

function search(query: string, shops: readonly string[] = SHOPS): readonly string[] {
  const options: readonly FieldOption[] = shops.map((value) => ({ value, label: value }));
  return findFilters(
    ORDERS_FILTERS.fieldGroups.flat(),
    ORDERS_FILTERS.quickOptions,
    (field) => (field.kind === "vocabulary" ? options : []),
    query,
  ).map(textOf);
}

test("names that start with the text come first, then words that do, then names that hold it", () => {
  expect(search("ami")).toEqual(["AmiAmi", "Big Ami", "Salami"]);
});

test("a field comes before a value that matches as well, and a quick filter between them", () => {
  expect(search("shipp", ["Shipper"])).toEqual([
    "a field",
    "a field",
    "a field",
    "quick Shipped",
    "Shipper",
  ]);
});

test("a field's title and a value together find that value", () => {
  expect(search("order date last")).toEqual([
    "orderDateStart Last 30 days",
    "orderDateStart Last month",
    "orderDateStart Last year",
  ]);
  expect(search("shop man")).toEqual(["Mandarake"]);
});

test("a search lists at most 50 results", () => {
  expect(
    search(
      "shop",
      Array.from({ length: 200 }, (_, index) => `Shop ${index}`),
    ),
  ).toHaveLength(50);
});

test.each([
  ["Good Smile", "good", 0],
  ["Good Smile", "smile", 1],
  ["Suruga-ya", "ya", 1],
  ["Good Smile", "mil", 2],
  ["Good Smile", "xyz", undefined],
  ["Good Smile", "  ", 0],
])("%s for %j ranks %p", (label, query, rank) => {
  expect(matchRank(label, query)).toBe(rank);
});
