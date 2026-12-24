import { describe, expect, test } from "bun:test";
import type { ShopTerm, TagTerm } from "@myakiba/contracts/vocabulary/schema";
import {
  describeUses,
  findShops,
  normalizeTerm,
  rankTerms,
  shopVariantGroups,
  usesOf,
} from "./vocabulary-suggestions";

const term = (value: string, uses: number, day: number, orderUses = 0): ShopTerm => ({
  value,
  uses: uses + orderUses,
  ownedUses: uses,
  orderUses,
  lastUsedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
});

describe("normalizeTerm", () => {
  test("drops all whitespace and lowercases", () => {
    expect(normalizeTerm("  Ami \t  Ami  ")).toBe("amiami");
  });
});

describe("rankTerms", () => {
  test("suggests the six most recent shops for an empty query", () => {
    const terms = Array.from({ length: 8 }, (_, day) => term(`Shop ${day}`, 10 - day, day + 1));

    expect(rankTerms(terms, "  ")).toEqual([
      "Shop 7",
      "Shop 6",
      "Shop 5",
      "Shop 4",
      "Shop 3",
      "Shop 2",
    ]);
  });

  test("puts prefix matches before substring matches, then more uses, then recency", () => {
    const terms = [
      term("Big Amiibo Shop", 50, 1),
      term("Amazon", 1, 1),
      term("AmiAmi", 5, 1),
      term("Amiami Outlet", 5, 2),
    ];

    expect(rankTerms(terms, "am")).toEqual([
      "Amiami Outlet",
      "AmiAmi",
      "Amazon",
      "Big Amiibo Shop",
    ]);
  });

  test("matches spacing and case loosely", () => {
    expect(rankTerms([term("Ami Ami", 1, 1)], "AMI  a")).toEqual(["Ami Ami"]);
  });

  test("shows one spelling per shop, the most used one, ranked by their combined uses", () => {
    const terms = [
      term("Mandarake", 4, 1),
      term("amiami", 1, 3),
      term("AmiAmi", 2, 1, 1),
      term(" AMIAMI ", 1, 2),
    ];

    expect(rankTerms(terms, "a")).toEqual(["AmiAmi", "Mandarake"]);
  });

  test("shows the spelling with the most uses, owned or not", () => {
    const terms = [
      { ...term("HobbyLink", 0, 1), uses: 3 },
      { ...term("hobby link", 1, 2), uses: 1 },
    ];

    expect(rankTerms(terms, "hobby")).toEqual(["HobbyLink"]);
  });

  test("stops at the limit", () => {
    const terms = Array.from({ length: 12 }, (_, index) => term(`Shop ${index}`, 1, 1));

    expect(rankTerms(terms, "shop")).toHaveLength(8);
    expect(rankTerms(terms, "shop", 3)).toHaveLength(3);
  });
});

describe("rankTerms over tags", () => {
  const tag = (value: string, uses: number, day: number): TagTerm => ({
    value,
    uses,
    ownedUses: 0,
    lastUsedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
  });

  test("shows one tag for every spelling that differs only in case and spaces, in its most-used spelling", () => {
    const tags = [
      tag("favorite", 1, 3),
      tag("Favorite", 3, 1),
      tag("fav orite", 1, 2),
      tag("fan art", 4, 1),
    ];

    expect(rankTerms(tags, "FAV")).toEqual(["Favorite"]);
    expect(rankTerms(tags, "f")).toEqual(["Favorite", "fan art"]);
  });
});

describe("shopVariantGroups", () => {
  test("groups spellings that differ only in case or spacing, the most used first", () => {
    const terms = [
      term("amiami", 1, 1),
      term("Mandarake", 4, 1),
      term("Suruga-ya", 2, 1),
      term("AmiAmi", 3, 1),
      term("mandarake", 1, 1),
      term("Ami Ami", 0, 1, 1),
    ];

    expect(shopVariantGroups(terms).map((group) => group.map((shop) => shop.value))).toEqual([
      ["Mandarake", "mandarake"],
      ["AmiAmi", "amiami", "Ami Ami"],
    ]);
  });

  test("leaves out a shop with one spelling", () => {
    expect(shopVariantGroups([term("AmiAmi", 3, 1), term("Ami", 1, 1)])).toEqual([]);
  });
});

describe("usesOf", () => {
  test("counts every Collection Item and Order the shops are saved on", () => {
    expect(usesOf([term("AmiAmi", 3, 1, 1), term("amiami", 1, 1, 2)])).toEqual({
      collectionItems: 4,
      orders: 3,
    });
  });
});

describe("describeUses", () => {
  test.each([
    [{ collectionItems: 2, orders: 1 }, "2 Collection Items and 1 Order"],
    [{ collectionItems: 1, orders: 0 }, "1 Collection Item"],
    [{ collectionItems: 0, orders: 3 }, "3 Orders"],
    [{ collectionItems: 0, orders: 0 }, "No Collection Items or Orders"],
  ])("words %o as %s", (uses, words) => {
    expect(describeUses(uses)).toBe(words);
  });
});

describe("findShops", () => {
  test("opens Orders on every spelling an Order has, and counts those Orders", () => {
    const terms = [term("AmiAmi", 40, 1, 5), term("Ami Ami", 0, 2, 1), term("amiami", 3, 3)];

    expect(findShops(terms, "amia", 3)).toEqual([
      { name: "AmiAmi", page: "orders", spellings: ["AmiAmi", "Ami Ami"], count: 6 },
    ]);
  });

  test("opens Collection when no Order has the Shop", () => {
    expect(findShops([term("Mandarake", 2, 1)], "manda", 3)).toEqual([
      { name: "Mandarake", page: "collection", spellings: ["Mandarake"], count: 2 },
    ]);
  });

  test("leaves out a Shop no page lists", () => {
    const onlyOnUnarrivedItem = { ...term("Surugaya", 1, 1), ownedUses: 0 };

    expect(findShops([onlyOnUnarrivedItem, term("Good Smile, Inc.", 0, 1, 4)], "s", 3)).toEqual([]);
  });
});
