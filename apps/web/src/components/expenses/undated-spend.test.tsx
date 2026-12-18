import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { SpendHeadline } from "./dashboard-shell";

afterEach(cleanup);

const money = { currency: "USD", locale: "en-US", isLoading: false } as const;
const line = (amount: string) => `${amount} not included (no date)`;

test("the Spend headline says how much paid Spend has no date", () => {
  render(<SpendHeadline headline={{ spend: 190_000, undatedSpend: 380_000 }} {...money} />);

  expect(screen.getByText("$1,900.00")).toBeTruthy();
  expect(screen.queryByText(line("$3,800.00"))).not.toBeNull();
});

test("a headline with no undated Spend shows no line", () => {
  render(<SpendHeadline headline={{ spend: 190_000, undatedSpend: 0 }} {...money} />);

  expect(screen.queryAllByText(/not included \(no date\)/).length).toBe(0);
});
