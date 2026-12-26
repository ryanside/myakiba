import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { stubLoadedFonts } from "../../../../test/stage";
import { CustomsFeesDemo } from ".";

stubLoadedFonts();

afterEach(cleanup);

const centsOf = (text: string | null | undefined) => {
  const [, dollars = ""] = /\$([\d,.]+)/u.exec(text ?? "") ?? [];
  return Math.round(Number(dollars.replaceAll(",", "")) * 100);
};

test("Spend by cost type covers the Paid Orders in the table beside it", () => {
  const { container } = render(<CustomsFeesDemo theme="dark" />);
  const paid = [...container.querySelectorAll(".mk-customs-fees-row")]
    .filter((row) => row.querySelector("[data-checked]"))
    .map((row) =>
      centsOf(row.querySelector("[aria-label]")?.getAttribute("aria-label") ?? row.textContent),
    );
  expect(paid).toHaveLength(3);
  const spend = [...container.querySelectorAll(".mk-customs-fees-line-value")].map((value) =>
    centsOf(value.getAttribute("aria-label")),
  );
  expect(spend).toHaveLength(5);
  const sum = (cents: readonly number[]) => cents.reduce((total, n) => total + n, 0);
  expect(sum(spend)).toBeGreaterThanOrEqual(sum(paid));
});
