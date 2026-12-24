import { expect, test } from "bun:test";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { isOverdue } from "./orders";

const on = (start: string, precision: ReleaseDate["precision"]): ReleaseDate => ({
  start,
  precision,
});

test.each([
  [on("2026-06-15", "day"), "2026-06-30", "2026-07-01"],
  [on("2026-06-01", "month"), "2026-06-30", "2026-07-01"],
  [on("2026-12-24", "day"), "2026-12-31", "2027-01-01"],
  [on("2026-01-01", "year"), "2026-12-31", "2027-01-01"],
])(
  "an Ordered Order releasing %o is not Overdue on %s and is on %s",
  (releaseDate, last, first) => {
    expect(isOverdue({ status: "Ordered", releaseDate }, last)).toBe(false);
    expect(isOverdue({ status: "Ordered", releaseDate }, first)).toBe(true);
  },
);

test("an Order that is Shipped, Owned or has no Order Release Date is never Overdue", () => {
  const releaseDate = on("2020-01-01", "day");
  expect(isOverdue({ status: "Shipped", releaseDate }, "2026-07-01")).toBe(false);
  expect(isOverdue({ status: "Owned", releaseDate }, "2026-07-01")).toBe(false);
  expect(isOverdue({ status: "Ordered", releaseDate: null }, "2026-07-01")).toBe(false);
});
