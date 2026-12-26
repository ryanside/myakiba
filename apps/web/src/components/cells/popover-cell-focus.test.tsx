import { afterEach, expect, test } from "bun:test";
import { Result } from "better-result";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import type { Saving } from "@/data/client";
import { stubFetch } from "../../../test/app-route";
import { PopoverDatePickerCell } from "./popover-date-picker-cell";
import { PopoverMultiInputCell } from "./popover-multi-input-cell";
import { PopoverRatingCell } from "./popover-rating-cell";
import { PopoverReleaseDateCell } from "./popover-release-date-cell";

afterEach(cleanup);

const onSubmit = async () => Result.ok();

const dateCell = <PopoverDatePickerCell value="2026-06-18" onSubmit={onSubmit} />;
const releaseCell = (
  <PopoverReleaseDateCell
    dateFormat="MM/DD/YYYY"
    value={{ start: "2026-06-18", precision: "day" }}
    orderId="order-1"
    onSubmit={onSubmit}
  />
);

function renderBetween(cell: ReactNode) {
  const reads: string[] = [];
  stubFetch((request) => {
    reads.push(request.url);
    return Response.json([]);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <button type="button">Before</button>
      <div data-testid="cell">{cell}</div>
      <button type="button">After</button>
    </QueryClientProvider>,
  );
  const trigger = within(screen.getByTestId("cell")).getByRole("button");
  const popup = () => document.querySelector('[data-slot="popover-content"]');
  return { user: userEvent.setup(), trigger, popup, reads };
}

test.each([
  ["date", dateCell],
  ["release date", releaseCell],
  ["rating", <PopoverRatingCell key="rating" value="7" onSubmit={onSubmit} />],
  [
    "fees",
    <PopoverMultiInputCell
      key="fees"
      inputs={[{ title: "Shipping", value: 1000, name: "shippingFee" }]}
      totalAmount={5000}
      currency="USD"
      locale="en-US"
      onSubmit={onSubmit}
    />,
  ],
])("Tab and Shift+Tab walk past a %s cell that was opened and closed", async (_name, cell) => {
  const { user, trigger, popup } = renderBetween(cell);
  const before = screen.getByRole("button", { name: "Before" });
  const after = screen.getByRole("button", { name: "After" });
  await user.click(trigger);
  await waitFor(() => expect(popup()).toBeTruthy());
  await user.keyboard("{Escape}");
  await waitFor(() => expect(popup()).toBeNull());

  before.focus();
  const visited: (Element | null)[] = [];
  for (const shift of [false, false, true, true]) {
    await user.tab({ shift });
    visited.push(document.activeElement);
  }
  expect(visited.map((element) => element?.textContent)).toEqual(
    [trigger, after, trigger, before].map((element) => element.textContent),
  );
});

test.each([
  ["date", dateCell, 0],
  ["release date", releaseCell, 1],
])(
  "a %s cell mounts its calendar only while open, and opens it on the saved month each time",
  async (_name, cell, readsOnceOpen) => {
    const { user, trigger, popup, reads } = renderBetween(cell);
    expect(document.querySelector('[data-slot="calendar"]')).toBeNull();
    expect(reads).toHaveLength(0);

    await user.click(trigger);
    await screen.findByRole("grid", { name: "June 2026" });
    await waitFor(() => expect(reads).toHaveLength(readsOnceOpen));
    await user.click(screen.getByRole("button", { name: /next month/i }));
    await screen.findByRole("grid", { name: "July 2026" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(popup()).toBeNull());

    await user.click(trigger);
    await screen.findByRole("grid", { name: "June 2026" });
  },
);

test.each([
  [
    "date",
    (saved: unknown[]) =>
      function DateCell() {
        const [value, setValue] = useState<string | null>("2026-06-18");
        return (
          <PopoverDatePickerCell
            value={value}
            onSubmit={async (next) => {
              saved.push(next);
              setValue(next);
              return Result.ok();
            }}
          />
        );
      },
    "2026-06-20",
  ],
  [
    "release date",
    (saved: unknown[]) =>
      function ReleaseDateCell() {
        const [value, setValue] = useState<ReleaseDate | null>({
          start: "2026-06-18",
          precision: "day",
        });
        return (
          <PopoverReleaseDateCell
            dateFormat="MM/DD/YYYY"
            value={value}
            onSubmit={async (next) => {
              saved.push(next);
              setValue(next);
              return Result.ok();
            }}
          />
        );
      },
    { start: "2026-06-20", precision: "day" },
  ],
])(
  "a second press on a day while a %s cell fades out keeps the date just picked",
  async (_name, cellSavingTo, picked) => {
    const saved: unknown[] = [];
    const Cell = cellSavingTo(saved);
    const { user, trigger } = renderBetween(<Cell />);
    await user.click(trigger);
    const day = await screen.findByRole("button", { name: /June 20th, 2026/ });

    fireEvent.click(day);
    fireEvent.click(day);

    expect(saved).toEqual([picked]);
  },
);

test.each([
  [
    "rating",
    (save: () => Saving) => <PopoverRatingCell label="Score" value="0.0" onSubmit={save} />,
    async () => screen.findByRole("button", { name: "8 stars" }),
  ],
  [
    "fees",
    (save: () => Saving) => (
      <PopoverMultiInputCell
        inputs={[{ title: "Shipping", value: 1000, name: "shippingFee" }]}
        totalAmount={5000}
        currency="USD"
        locale="en-US"
        onSubmit={save}
      />
    ),
    async () => {
      fireEvent.change(await screen.findByLabelText("Shipping"), { target: { value: "20.00" } });
      return screen.getByRole("button", { name: "Save" });
    },
  ],
  [
    "release date",
    (save: () => Saving) => (
      <PopoverReleaseDateCell dateFormat="MM/DD/YYYY" value={null} offerMonths onSubmit={save} />
    ),
    async () => {
      fireEvent.click(await screen.findByRole("combobox", { name: "Month" }));
      const [, nextMonth] = await screen.findAllByRole("option", { name: /^[A-Z][a-z]{2} \d{4}$/ });
      if (!nextMonth) throw new Error("the Month list offers no second month");
      return nextMonth;
    },
  ],
])(
  "a press while a %s cell fades out after Escape writes nothing",
  async (_name, cellSavingWith, reachControl) => {
    let writes = 0;
    const { user, trigger, popup } = renderBetween(
      cellSavingWith(async () => {
        writes++;
        return Result.ok();
      }),
    );
    await user.click(trigger);
    const control = await reachControl();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(popup()?.matches("[data-closed]")).toBe(true);
    // A Select's option takes a click only when the press started on it.
    fireEvent.pointerDown(control);
    fireEvent.click(control);
    await act(() => Bun.sleep(30));

    expect(writes).toBe(0);
  },
);

test.each([
  [
    "a date",
    <PopoverDatePickerCell key="date" value={null} onSubmit={onSubmit} />,
    "Choose a date",
  ],
  [
    "a labelled date",
    <PopoverDatePickerCell key="labelled" label="Order Date" value={null} onSubmit={onSubmit} />,
    "Order Date",
  ],
  ["a release date", releaseCell, "Choose a date"],
  [
    "a labelled release date",
    <PopoverReleaseDateCell
      dateFormat="MM/DD/YYYY"
      key="release"
      label="Release"
      value={null}
      onSubmit={onSubmit}
    />,
    "Release",
  ],
])("the popup of %s cell has a name", async (_name, cell, name) => {
  const { user, trigger } = renderBetween(cell);
  await user.click(trigger);
  expect(await screen.findByRole("dialog", { name })).toBeTruthy();
});
