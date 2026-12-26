import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Label } from "./label";

test("a label names the field its htmlFor points at, and a click on it goes there", async () => {
  render(
    <>
      <Label htmlFor="shop">Shop</Label>
      <input id="shop" />
    </>,
  );
  const field = screen.getByRole("textbox", { name: "Shop" });

  await userEvent.setup().click(screen.getByText("Shop"));

  expect(document.activeElement).toBe(field);
});

test("a label names the control inside it, and a click on its text presses it", async () => {
  render(
    <Label>
      <input type="checkbox" />
      <span>AmiAmi</span>
    </Label>,
  );
  const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "AmiAmi" });

  await userEvent.setup().click(screen.getByText("AmiAmi"));

  expect(box.checked).toBe(true);
});
