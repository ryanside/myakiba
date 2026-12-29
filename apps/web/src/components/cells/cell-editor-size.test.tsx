import { describe, expect, test } from "bun:test";
import { Result } from "better-result";
import { fireEvent, render, screen } from "@testing-library/react";
import { InlineCountCell } from "./inline-count-cell";
import { InlineCurrencyCell } from "./inline-currency-cell";
import { InlineTextCell } from "./inline-text-cell";
import { PopoverMultiInputCell } from "./popover-multi-input-cell";

const noop = async () => Result.ok();

function fontSizeClasses(field: HTMLElement): string[] {
  return [...field.classList]
    .filter((token) => /^(?!file:)([a-z-]+:)*text-(xs|sm|base|lg)$/.test(token))
    .toSorted();
}

describe("an open cell editor is 16px on phones and under touch, and 13px from md up with a mouse", () => {
  test("in a text cell", () => {
    render(<InlineTextCell label="Shop" value="AmiAmi" onSubmit={noop} />);
    fireEvent.focus(screen.getByRole("button"));

    expect(fontSizeClasses(screen.getByRole("textbox", { name: "Shop" }))).toEqual([
      "md:pointer-fine:text-sm",
      "text-base",
    ]);
  });

  test("in a count cell", () => {
    render(<InlineCountCell label="Count" value={1} onSubmit={noop} />);
    fireEvent.click(screen.getByRole("button"));

    expect(fontSizeClasses(screen.getByRole("spinbutton", { name: "Count" }))).toEqual([
      "md:pointer-fine:text-sm",
      "text-base",
    ]);
  });

  test("in a fees field, 12px from md up with a mouse", () => {
    render(
      <PopoverMultiInputCell
        inputs={[{ title: "Shipping", value: 1000, name: "shippingFee" }]}
        totalAmount={1000}
        currency="USD"
        locale="en-US"
        onSubmit={noop}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "$10.00" }));

    expect(fontSizeClasses(screen.getByLabelText("Shipping"))).toEqual([
      "md:pointer-fine:text-xs",
      "text-base",
    ]);
  });

  test("in a currency cell", () => {
    render(
      <InlineCurrencyCell
        label="Price"
        value={1000}
        currency="USD"
        locale="en-US"
        onSubmit={noop}
      />,
    );
    fireEvent.click(screen.getByRole("button"));

    expect(fontSizeClasses(screen.getByRole("textbox", { name: "Price" }))).toEqual([
      "md:pointer-fine:text-sm",
      "text-base",
    ]);
  });
});
