import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { ExpensesFilters } from "./expenses/filters";

function presses(element: Element): boolean {
  const classes = element.classList;
  return (
    (classes.contains("press") || classes.contains("press-text")) && !classes.contains("press-none")
  );
}

test("the field triggers of the Expenses filters keep still when pressed", () => {
  const { container } = render(
    <ExpensesFilters
      filters={{}}
      isLoading={false}
      shopOptions={["AmiAmi"]}
      onChange={() => {}}
      onClear={() => {}}
    />,
  );
  const triggers = [...container.querySelectorAll("[aria-haspopup], [role=combobox]")];

  expect(triggers.length).toBeGreaterThan(0);
  expect(triggers.filter(presses)).toEqual([]);
});
