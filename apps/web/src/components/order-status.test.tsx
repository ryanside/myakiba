import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderStatusSelect } from "@/components/form-fields";

const drawing = (option: HTMLElement) => option.querySelector("svg[aria-hidden] path");

test("each status in the menu has a drawing of its own and is still named by its word alone", async () => {
  render(<OrderStatusSelect id="status" value="Ordered" onChange={() => {}} />);
  const field = screen.getByRole("combobox");
  expect(field.textContent).toBe("Ordered");
  expect(drawing(field)).not.toBeNull();

  await userEvent.click(field);
  const options = ["Ordered", "Shipped", "Owned"].map((name) =>
    screen.getByRole("option", { name }),
  );

  expect(new Set(options.map((option) => drawing(option)?.getAttribute("d"))).size).toBe(3);
});
