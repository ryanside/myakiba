import { expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { wholeFont } from "@/lib/load-font";
import { ListHeading } from "./list-heading";

Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { ready: Promise.resolve() },
});

test("a short multiline description can be expanded to read its saved line breaks", async () => {
  await act(async () => {
    render(<ListHeading title="Shopping" description={"Buy first\nBuy later"} count="2 items" />);
  });

  const more = screen.getByRole("button", { name: "Show more" });
  expect(more.textContent).toBe("[show more]");
  expect(more.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(more);

  const less = screen.getByRole("button", { name: "Show less" });
  expect(less.textContent).toBe("[show less]");
  expect(less.getAttribute("aria-expanded")).toBe("true");
  const description = screen.getByText(/Buy first/);
  expect(description.textContent).toBe("Buy first\nBuy later");
  expect(description.classList.contains("whitespace-pre-wrap")).toBe(true);

  await act(async () => {
    fireEvent.click(less);
  });
  expect(screen.getByRole("button", { name: "Show more" }).getAttribute("aria-expanded")).toBe(
    "false",
  );
});

test("a short single-line description needs no expansion toggle", async () => {
  await act(async () => {
    render(<ListHeading title="Shopping" description="Buy first" count="2 items" />);
  });
  expect(screen.queryByRole("button")).toBeNull();
});

test("a lone carriage return needs no expansion toggle", async () => {
  await act(async () => {
    render(<ListHeading title="Shopping" description={"Buy first\rBuy later"} count="2 items" />);
  });
  expect(screen.queryByRole("button")).toBeNull();
});

test("a line that fits once a larger font file sets it needs no expansion toggle", async () => {
  let textWidth = 101;
  const real = Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth");
  Object.defineProperty(Element.prototype, "scrollWidth", {
    configurable: true,
    get: () => textWidth,
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 100,
  });
  try {
    await act(async () => {
      render(<ListHeading title="Tōkyō" description="Buy first" count="2 items" />);
    });
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeNull();

    textWidth = 100;
    act(() => {
      wholeFont.dispatchEvent(new Event("change"));
    });
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  } finally {
    if (real) Object.defineProperty(Element.prototype, "scrollWidth", real);
    Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  }
});
