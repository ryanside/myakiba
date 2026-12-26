import { afterEach, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Panic, Result } from "better-result";
import { InlineCountCell } from "./inline-count-cell";

const consoleError = spyOn(console, "error").mockImplementation(() => {});

afterEach(() => {
  cleanup();
  consoleError.mockClear();
});

function editTo(count: number, from = 1) {
  act(() => screen.getByRole("button", { name: `${from}, edit Count` }).click());
  const input = screen.getByRole("spinbutton");
  fireEvent.change(input, { target: { value: String(count) } });
  fireEvent.keyDown(input, { key: "Enter" });
}

test("a count that saves reports nothing", async () => {
  const saved: number[] = [];
  render(
    <InlineCountCell
      label="Count"
      value={1}
      onSubmit={async (count) => {
        saved.push(count);
        return Result.ok();
      }}
    />,
  );
  editTo(2);

  await waitFor(() => expect(saved).toEqual([2]));
  expect(consoleError).not.toHaveBeenCalled();
});

test.each([
  [-3, 1],
  [1500, 999],
] as const)(
  "a typed count of %p saves as %p, inside what a Collection edit takes",
  async (typed, kept) => {
    const saved: number[] = [];
    render(
      <InlineCountCell
        label="Count"
        value={5}
        onSubmit={async (count) => {
          saved.push(count);
          return Result.ok();
        }}
      />,
    );
    editTo(typed, 5);

    await waitFor(() => expect(saved).toEqual([kept]));
  },
);

test("a count can be emptied and typed again", async () => {
  const saved: number[] = [];
  render(
    <InlineCountCell
      label="Count"
      value={3}
      onSubmit={async (count) => {
        saved.push(count);
        return Result.ok();
      }}
    />,
  );
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("button", { name: "3, edit Count" }));
  const input = screen.getByRole<HTMLInputElement>("spinbutton");

  await user.keyboard("{End}{Backspace}");
  expect(input.value).toBe("");
  await user.keyboard("5");
  expect(input.value).toBe("5");
  await user.keyboard("{Enter}");

  await waitFor(() => expect(saved).toEqual([5]));
});

test.each([
  ["0", "0", 1],
  ["05", "5", 5],
])("typing %s over a count shows %s and saves %p", async (typed, shown, kept) => {
  const saved: number[] = [];
  render(
    <InlineCountCell
      label="Count"
      value={3}
      onSubmit={async (count) => {
        saved.push(count);
        return Result.ok();
      }}
    />,
  );
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("button", { name: "3, edit Count" }));

  await user.keyboard(`{End}{Backspace}${typed}`);
  expect(screen.getByRole<HTMLInputElement>("spinbutton").value).toBe(shown);
  await user.keyboard("{Enter}");

  await waitFor(() => expect(saved).toEqual([kept]));
});

test("text that is not a number leaves the count on show as it was", async () => {
  const saved: number[] = [];
  render(
    <InlineCountCell
      label="Count"
      value={3}
      onSubmit={async (count) => {
        saved.push(count);
        return Result.ok();
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "3, edit Count" }));
  const input = screen.getByRole<HTMLInputElement>("spinbutton");
  fireEvent.change(input, { target: { value: "7" } });

  // A browser reads such text as an empty value with this flag on; happy-dom has no such text.
  Object.defineProperty(input, "validity", { value: { badInput: true } });
  fireEvent.change(input, { target: { value: "" } });
  expect(input.value).toBe("7");
  fireEvent.keyDown(input, { key: "Enter" });

  await waitFor(() => expect(saved).toEqual([7]));
});

test("a count submit that rejects is reported as a defect", async () => {
  const rejection = new TypeError("onSubmit is not a function");
  render(<InlineCountCell label="Count" value={1} onSubmit={() => Promise.reject(rejection)} />);
  editTo(2);

  await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1));
  const [reported] = consoleError.mock.calls[0] ?? [];
  expect(Panic.is(reported) && reported.cause).toBe(rejection);
});
