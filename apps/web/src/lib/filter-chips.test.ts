import { describe, expect, test } from "bun:test";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import { activeChips } from "./filter-chips";
import type { ChipFilters } from "./filter-chips";

const NAMES = new Map([
  ["entry-miku", "Hatsune Miku"],
  ["entry-gsc", "Good Smile Company"],
]);

const chipsOf = (filters: ChipFilters) =>
  activeChips(filters, {
    currency: "GBP",
    locale: "en-GB",
    dateFormat: "DD/MM/YYYY",
    entryName: (id) => NAMES.get(id) ?? "Unknown entry",
    today: "2026-03-15",
    presetsOf: (start) => (start === "orderDateStart" ? ["Last month", "This year"] : []),
  });

const CASES: readonly [ChipFilters, string][] = [
  [{ ids: ["c-1", "c-2"] }, "Just added: 2 items"],
  [{ ids: ["c-1"] }, "Just added: 1 item"],
  [{ status: ["Ordered", "Shipped"] }, "Status: Ordered, Shipped"],
  [{ paid: true }, "Paid"],
  [{ paid: false }, "Unpaid"],
  [{ overdue: true }, "Overdue"],
  [{ category: ["Prepainted", "Plushes"] }, "Category: Prepainted, Plushes"],
  [{ entries: ["entry-miku", "entry-gsc"] }, "Entries: Hatsune Miku, Good Smile Company"],
  [{ shop: ["AmiAmi"] }, "Shop: AmiAmi"],
  [{ shop: ["", "AmiAmi"] }, "Shop: Unassigned, AmiAmi"],
  [{ scale: ["1/7"] }, "Scale: 1/7"],
  [{ tags: ["Favorite", "Grail"] }, "Tags: Favorite, Grail"],
  [{ condition: ["New"] }, "Condition: New"],
  [{ shipMethod: ["EMS", "DHL"] }, "Shipping Method: EMS, DHL"],
  [{ paidMin: 1000, paidMax: 2550 }, "Price: £10.00 – £25.50"],
  [{ paidMin: 0 }, "Price: £0.00 or more"],
  [{ paidMax: 2550 }, "Price: £25.50 or less"],
  [{ totalMin: 100, totalMax: 200 }, "Total: £1.00 – £2.00"],
  [{ shippingFeeMin: 1, shippingFeeMax: 200 }, "Shipping Fee: £0.01 – £2.00"],
  [{ paidItemsMin: 1 }, "Paid Items: 1 or more"],
  [{ releaseMonth: "this" }, "Release Date: This month"],
  [
    { releaseDateStart: "2026-06-01", releaseDateEnd: "2026-06-30" },
    "Release Date: 01/06/2026 – 30/06/2026",
  ],
  [
    { relDateStart: "2026-06-01", relDateEnd: "2026-06-30" },
    "Release Date: 01/06/2026 – 30/06/2026",
  ],
  [{ orderDateStart: "2026-06-01" }, "Order Date: from 01/06/2026"],
  [{ orderDateStart: "2026-02-01", orderDateEnd: "2026-02-28" }, "Order Date: Last month"],
  [{ orderDateEnd: "2026-06-30" }, "Order Date: until 30/06/2026"],
  [
    { payDateStart: "2026-06-01", payDateEnd: "2026-06-30" },
    "Payment Date: 01/06/2026 – 30/06/2026",
  ],
  [
    { shipDateStart: "2026-06-01", shipDateEnd: "2026-06-30" },
    "Shipping Date: 01/06/2026 – 30/06/2026",
  ],
  [
    { colDateStart: "2026-06-01", colDateEnd: "2026-06-30" },
    "Collection Date: 01/06/2026 – 30/06/2026",
  ],
  [
    { expenseDateStart: "2026-06-01", expenseDateEnd: "2026-06-30" },
    "Expense Date: 01/06/2026 – 30/06/2026",
  ],
  [{ undated: true }, "No date"],
  [{ relPriceMax: 1550 }, "Release Price: 15.50 or less"],
  [{ relPriceMin: 1_000_000, relPriceMax: 2_000_000 }, "Release Price: 10,000 – 20,000"],
  [{ relCurrency: ["JPY", "USD"] }, "Release Price Currency: JPY, USD"],
];

describe("each filter shows one chip, and removing that chip clears all of it", () => {
  test.each(CASES)("%j", (filters, text) => {
    const [chip, ...others] = chipsOf(filters);

    expect(chip?.text).toBe(text);
    expect(others).toEqual([]);
    const left = Object.keys(filters).filter((key) => !chip?.keys.some((own) => own === key));
    expect(left).toEqual([]);
  });

  test("the cases above hold every filter the two pages accept", () => {
    const notFilters = ["sort", "order", "search"];
    const accepted = new Set<string>([
      ...collectionSearchSchema.keyof().options,
      ...ordersPageSearchSchema.keyof().options,
    ]);
    const covered = new Set(CASES.flatMap(([filters]) => Object.keys(filters)));

    expect([...accepted].filter((key) => !covered.has(key)).toSorted()).toEqual(
      notFilters.toSorted(),
    );
  });
});

test("a chosen release month and the typed dates it replaces are one chip", () => {
  expect(
    chipsOf({
      releaseMonth: "next",
      releaseDateStart: "2020-01-01",
      releaseDateEnd: "2020-01-31",
    }),
  ).toEqual([
    {
      keys: ["releaseMonth", "releaseDateStart", "releaseDateEnd"],
      text: "Release Date: Next month",
    },
  ]);
});

const RELEASE_PRICES: readonly [ChipFilters, string][] = [
  [{ relCurrency: ["JPY"], relPriceMin: 1_000_000 }, "Release Price: JP¥10,000 or more"],
  [
    { relCurrency: ["USD"], relPriceMin: 1000, relPriceMax: 2550 },
    "Release Price: US$10.00 – US$25.50",
  ],
  [{ relCurrency: ["JPY", "USD"], relPriceMin: 1_000_000 }, "Release Price: 10,000 or more"],
  [{ relCurrency: [], relPriceMin: 1_000_000 }, "Release Price: 10,000 or more"],
  [{ relCurrency: ["not-a-currency"], relPriceMin: 1_000_000 }, "Release Price: 10,000 or more"],
];

test.each(RELEASE_PRICES)(
  "a Release Price is in its one picked currency, never the viewer's: %j",
  (filters, text) => {
    expect(chipsOf(filters).find(({ keys }) => keys.includes("relPriceMin"))?.text).toBe(text);
  },
);

test("a filter that narrows nothing has no chip", () => {
  expect(chipsOf({ shop: [], ids: [], overdue: false, undated: false })).toEqual([]);
});
