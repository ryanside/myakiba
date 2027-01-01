import { afterEach, expect, setSystemTime, test } from "bun:test";
import { act, render, screen } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { CalendarDayPicker } from "@/components/calendar/calendar-day-picker";
import { useToday } from "./use-today";
import { advanceTo, heldTimers, holdLongTimers, releaseTimers } from "../../test/held-midnight";

function Today() {
  return <p aria-label="today">{useToday()}</p>;
}

afterEach(() => {
  focusManager.setFocused(undefined);
  releaseTimers();
});

test("the day rolls at the new zone's midnight after the zone changes and the tab regains focus", () => {
  process.env.TZ = "America/New_York";
  setSystemTime(new Date("2026-10-16T16:00:00Z"));
  holdLongTimers();
  render(<Today />);

  process.env.TZ = "Europe/London";
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  advanceTo("2026-10-16T23:00:01Z");

  expect(screen.getByLabelText("today").textContent).toBe("2026-10-17");
});

test("an unmounted page leaves no midnight timer behind after the tab regains focus", () => {
  process.env.TZ = "America/New_York";
  setSystemTime(new Date("2026-10-16T16:00:00Z"));
  holdLongTimers();
  const view = render(<Today />);
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  view.unmount();

  expect(heldTimers()).toEqual([]);
});

test("the Calendar's days move their mark to the new day at midnight", () => {
  process.env.TZ = "America/New_York";
  setSystemTime(new Date("2026-10-16T16:00:00Z"));
  holdLongTimers();
  render(
    <CalendarDayPicker
      shown={{ month: 10, year: 2026 }}
      releases={[]}
      selectedDays={new Set()}
      onToggleDay={() => {}}
    />,
  );
  const marked = () =>
    [...document.querySelectorAll("[aria-current=date]")].map((day) => day.textContent);
  expect(marked()).toEqual(["16"]);

  advanceTo("2026-10-17T04:00:01Z");

  expect(marked()).toEqual(["17"]);
});
