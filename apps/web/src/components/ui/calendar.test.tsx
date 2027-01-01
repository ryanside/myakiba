import { afterEach, beforeEach, expect, jest, setSystemTime, test } from "bun:test";
import { Result } from "better-result";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { ReactElement } from "react";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { PopoverReleaseDateCell } from "@/components/cells/popover-release-date-cell";
import { DatePicker } from "./date-picker";
import { runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

type Picker = (props: {
  readonly value: string | null;
  readonly onPick: (day: string | null) => void;
}) => ReactElement;

const pickers: readonly (readonly [string, Picker])[] = [
  ["a form's date picker", ({ value, onPick }) => <DatePicker value={value} onChange={onPick} />],
  [
    "a table's date cell",
    ({ value, onPick }) => (
      <PopoverDatePickerCell
        value={value}
        onSubmit={async (day) => {
          onPick(day);
          return Result.ok();
        }}
      />
    ),
  ],
  [
    "a release date cell",
    ({ value, onPick }) => (
      <PopoverReleaseDateCell
        dateFormat="MM/DD/YYYY"
        value={value ? { start: value, precision: "day" } : null}
        onSubmit={async (release) => {
          onPick(release?.start ?? null);
          return Result.ok();
        }}
      />
    ),
  ],
];

beforeEach(() => {
  setSystemTime(new Date(2026, 11, 23, 12));
});

afterEach(() => {
  setSystemTime();
});

async function open(Picker: Picker, saved: string | null) {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const picked: (string | null)[] = [];
  function Field() {
    const [value, setValue] = useState(saved);
    return (
      <Picker
        value={value}
        onPick={(day) => {
          picked.push(day);
          setValue(day);
        }}
      />
    );
  }
  render(<Field />);
  await user.click(screen.getByRole("button"));
  await screen.findByRole("grid");
  return { user, picked };
}

const yearList = () => screen.getByRole<HTMLSelectElement>("combobox", { name: /year/i });
const day = (name: RegExp) => within(screen.getByRole("grid")).getByRole("button", { name });

test.each(pickers)("%s picks a day in a later year from the year list", async (_, Picker) => {
  const { user, picked } = await open(Picker, null);
  await user.selectOptions(yearList(), "2036");
  await user.click(day(/December 31st, 2036/));
  expect(picked).toEqual(["2036-12-31"]);
});

test.each(pickers)("%s steps from December into the next year", async (_, Picker) => {
  const { user, picked } = await open(Picker, null);
  await user.click(screen.getByRole("button", { name: /next month/i }));
  await user.click(day(/January 15th, 2027/));
  expect(picked).toEqual(["2027-01-15"]);
});

test.each(pickers)("%s picks a day in the next year with the keyboard", async (_, Picker) => {
  const { user, picked } = await open(Picker, "2026-12-09");
  while (!screen.getByRole("grid").contains(document.activeElement)) await user.tab();
  await user.keyboard("{Shift>}{PageDown}{/Shift}{ArrowDown}{ArrowRight}{Enter}");
  expect(picked).toEqual(["2027-12-17"]);
});

test.each(pickers)("%s opens a saved date outside the list on its own month", async (_, Picker) => {
  for (const [saved, grid] of [
    ["2050-03-09", "March 2050"],
    ["1899-05-09", "May 1899"],
  ] as const) {
    const { user } = await open(Picker, saved);
    expect(screen.getByRole("grid", { name: grid })).toBeTruthy();
    expect(yearList().selectedOptions[0]?.textContent).toBe(saved.slice(0, 4));

    await user.selectOptions(yearList(), "2026");
    await user.selectOptions(yearList(), saved.slice(0, 4));
    expect(screen.getByRole("grid", { name: grid })).toBeTruthy();
    cleanup();
  }
});

const closed = () => waitFor(() => expect(screen.queryByRole("grid")).toBeNull());

test.each(pickers)("%s closes once a day is picked", async (_, Picker) => {
  const { user, picked } = await open(Picker, "2026-12-09");
  await user.click(day(/December 15th, 2026/));
  expect(picked).toEqual(["2026-12-15"]);
  await closed();
});

test.each(pickers)("%s keeps its date when the selected day is pressed", async (_, Picker) => {
  const { user, picked } = await open(Picker, "2026-12-09");
  await user.click(day(/December 9th, 2026/));
  await closed();
  expect(picked).toEqual([]);
});

test.each(pickers)("%s removes its date with Clear", async (_, Picker) => {
  const { user, picked } = await open(Picker, "2026-12-09");
  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(picked).toEqual([null]);
  await closed();
});

test.each(pickers)("%s without a date has nothing to clear", async (_, Picker) => {
  await open(Picker, null);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Clear" }).disabled).toBe(true);
});
