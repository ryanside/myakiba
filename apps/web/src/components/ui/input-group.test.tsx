import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PasswordInput } from "@/components/auth/password-input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./input-group";
import { Label } from "./label";

test("a click on the icon beside a field puts the cursor in the field", async () => {
  render(
    <InputGroup>
      <InputGroupAddon>
        <svg data-testid="icon" />
      </InputGroupAddon>
      <InputGroupInput aria-label="Search settings" />
    </InputGroup>,
  );

  await userEvent.setup().click(screen.getByTestId("icon"));

  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Search settings" }));
});

test("a button beside a field keeps its own name and focus, and leaves the field's name alone", async () => {
  render(
    <>
      <Label htmlFor="password">Password</Label>
      <PasswordInput id="password" />
    </>,
  );
  const field = screen.getByLabelText<HTMLInputElement>("Password", { exact: true });
  const user = userEvent.setup();

  await user.click(screen.getByRole("button", { name: "Show password" }));

  expect(field.type).toBe("text");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide password" }));

  await user.tab({ shift: true });
  expect(document.activeElement).toBe(field);
});
