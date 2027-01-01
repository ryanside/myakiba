import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { Result } from "better-result";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { PopoverReleaseDateCell } from "./popover-release-date-cell";
import { answerFetch } from "../../../test/fetch";

const JUNE: ReleaseDate = { start: "2026-06-01", precision: "month" };
const JUNE_FIRST: ReleaseDate = { start: "2026-06-01", precision: "day" };

beforeEach(() => {
  const releases = [
    { releaseDate: JUNE, itemImage: null },
    { releaseDate: JUNE_FIRST, itemImage: null },
  ];
  answerFetch(async () => Response.json(releases));
});

afterEach(() => {
  setSystemTime();
});

function EditOrderCell({
  initial,
  saved,
}: {
  readonly initial: ReleaseDate | null;
  readonly saved: (ReleaseDate | null)[];
}) {
  const [value, setValue] = useState(initial);
  return (
    <PopoverReleaseDateCell
      dateFormat="MM/DD/YYYY"
      value={value}
      orderId="order-1"
      triggerVariant="outline"
      placeholder="Select release"
      onSubmit={async (next) => {
        saved.push(next);
        setValue(next);
        return Result.ok();
      }}
    />
  );
}

function renderCell(initial: ReleaseDate | null) {
  const saved: (ReleaseDate | null)[] = [];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <EditOrderCell initial={initial} saved={saved} />
    </QueryClientProvider>,
  );
  return { saved, trigger: () => screen.getByRole("button") };
}

const releaseGroup = () => screen.findByRole("group", { name: "From your items" });

async function pickRelease(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await within(await releaseGroup()).findByRole("button", { name }));
}

async function pickDay(user: ReturnType<typeof userEvent.setup>, day: RegExp) {
  const grid = await screen.findByRole("grid");
  await user.click(within(grid).getByRole("button", { name: day }));
}

test("an Order Item's month-only release saves as its month, and a day picked over it saves as that day", async () => {
  const user = userEvent.setup();
  const { saved, trigger } = renderCell(null);

  await user.click(trigger());
  await pickRelease(user, "Jun 2026");
  expect(saved).toEqual([JUNE]);
  expect(trigger().textContent).toContain("Jun 2026");

  await user.click(trigger());
  await pickDay(user, /June 18th, 2026/);
  expect(saved).toEqual([JUNE, { start: "2026-06-18", precision: "day" }]);
  expect(trigger().textContent).toContain("Jun 18, 2026");
});

test("a day picked by hand saves as a day, and a month-only release picked over it saves as its month", async () => {
  const user = userEvent.setup();
  const { saved, trigger } = renderCell({ start: "2026-06-18", precision: "day" });

  await user.click(trigger());
  await pickRelease(user, "Jun 2026");
  expect(saved).toEqual([JUNE]);
  expect(trigger().textContent).toContain("Jun 2026");
  expect(trigger().textContent).not.toContain("1st");
});

test("a month-only release and a release on the 1st of that month are two choices, and Clear saves no date", async () => {
  const user = userEvent.setup();
  const { saved, trigger } = renderCell(JUNE);

  await user.click(trigger());
  const choices = await within(await releaseGroup()).findAllByRole("button");
  expect(
    choices.map((choice) => [choice.textContent, choice.getAttribute("aria-pressed")]),
  ).toEqual([
    ["Jun 2026", "true"],
    ["06/01/2026", "false"],
  ]);
  await user.click(screen.getByRole("button", { name: "Clear" }));

  expect(saved).toEqual([null]);
  expect(trigger().textContent).toContain("Select release");
});

const markedDays = (grid: HTMLElement) =>
  [...grid.querySelectorAll('[data-selected-single="true"]')].map((day) => day.textContent);

test("a month-only date marks no day on the calendar, and opens on its month", async () => {
  const user = userEvent.setup();
  const { trigger } = renderCell(JUNE);

  await user.click(trigger());
  const grid = await screen.findByRole("grid");
  expect(markedDays(grid)).toEqual([]);
  expect(grid.getAttribute("aria-label") ?? "").toContain("June 2026");
});

test("a day-precise date marks its day on the calendar", async () => {
  const user = userEvent.setup();
  const { trigger } = renderCell(JUNE_FIRST);

  await user.click(trigger());
  expect(markedDays(await screen.findByRole("grid"))).toEqual(["1"]);
});

test("the field takes its label's name, as the date field it replaced in Merge did", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <label htmlFor="release">Release</label>
      <PopoverReleaseDateCell
        dateFormat="MM/DD/YYYY"
        id="release"
        value={JUNE}
        triggerVariant="outline"
        onSubmit={async () => Result.ok()}
      />
    </QueryClientProvider>,
  );

  const field = screen.getByRole("button", { name: "Release" });
  const describedBy = field.getAttribute("aria-describedby") ?? "";
  expect(document.querySelector(`#${describedBy}`)?.textContent).toBe("Jun 2026");
});

test("the form field shows its day as the date fields beside it do, with the full date on hover", () => {
  const { trigger } = renderCell({ start: "2027-01-13", precision: "day" });

  expect(trigger().textContent).toBe("Jan 13, 2027");
  expect(screen.getByTitle("January 13th, 2027").textContent).toBe("Jan 13, 2027");
});

test("the button under the calendar saves the month in view as a month", async () => {
  const user = userEvent.setup();
  const { saved, trigger } = renderCell({ start: "2026-06-18", precision: "day" });

  await user.click(trigger());
  await user.selectOptions(await screen.findByRole("combobox", { name: /year/i }), "2014");
  await user.click(screen.getByRole("button", { name: /next month/i }));
  await user.click(screen.getByRole("button", { name: "Sometime in Jul 2014", pressed: false }));

  expect(saved).toEqual([{ start: "2014-07-01", precision: "month" }]);
  expect(trigger().textContent).toContain("Jul 2014");
});

test("a saved month is the one pressed, and pressing it again saves nothing", async () => {
  const user = userEvent.setup();
  const { saved, trigger } = renderCell(JUNE);

  await user.click(trigger());
  await user.click(
    await screen.findByRole("button", { name: "Sometime in Jun 2026", pressed: true }),
  );

  expect(saved).toEqual([]);
});

test("an Order whose Items have no release date says so beside the calendar", async () => {
  answerFetch(async () => Response.json([]));
  const user = userEvent.setup();
  const { trigger } = renderCell(null);

  await user.click(trigger());

  expect(await within(await releaseGroup()).findByText("No dates yet")).toBeTruthy();
});
