import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Button, buttonVariants } from "./button";

function renderButton(width: number, onPointerDown?: () => void): HTMLElement {
  render(<Button onPointerDown={onPointerDown}>Save</Button>);
  const button = screen.getByRole("button", { name: "Save" });
  Object.defineProperty(button, "offsetWidth", { value: width });
  return button;
}

describe("Button press", () => {
  test("a pointer press hands the button's width to the press", () => {
    const button = renderButton(600);
    fireEvent.pointerDown(button);
    expect(button.style.getPropertyValue("--press-width")).toBe("600");
  });

  test("a key press hands the button's width to the press", () => {
    const button = renderButton(320);
    fireEvent.keyDown(button, { key: " " });
    expect(button.style.getPropertyValue("--press-width")).toBe("320");
  });

  test("the caller's pointer handler still runs", () => {
    let calls = 0;
    const button = renderButton(120, () => {
      calls += 1;
    });
    fireEvent.pointerDown(button);
    expect(calls).toBe(1);
  });
});

const borderColors = (element: HTMLElement) =>
  [...element.classList].filter((name) => /^border-[a-z]/u.test(name));

test.each(["default", "outline", "secondary", "ghost", "destructive", "link"] as const)(
  "a link styled as the %s button has that button's border color and no other",
  (variant) => {
    render(
      <>
        <a href="/add" className={buttonVariants({ variant })}>
          Add
        </a>
        <Button variant={variant}>Save</Button>
      </>,
    );
    const color = variant === "outline" ? "border-border" : "border-transparent";
    expect(borderColors(screen.getByRole("link"))).toEqual([color]);
    expect(borderColors(screen.getByRole("button"))).toEqual([color]);
  },
);
