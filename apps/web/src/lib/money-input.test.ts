import { expect, test } from "bun:test";
import { moneyDraft, priceDraft } from "./money-input";

test("a money field opens on whole amounts only in a currency with no decimals, and on every stored fraction", () => {
  expect(moneyDraft(500_000, "JPY")).toBe("5000");
  expect(moneyDraft(0, "KRW")).toBe("0");
  expect(moneyDraft(5025, "JPY")).toBe("50.25");
  expect(moneyDraft(5050, "VND")).toBe("50.50");
  expect(moneyDraft(500_000, "USD")).toBe("5000.00");
});

test("a Price field opens empty for no price", () => {
  expect(priceDraft(0, "JPY")).toBe("");
  expect(priceDraft(500_000, "JPY")).toBe("5000");
});
