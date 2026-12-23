import { afterEach, expect, test } from "bun:test";
import { Result } from "better-result";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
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
    value={{ start: "2026-06-18", precision: "day" }}
    orderId="order-1"
    onSubmit={onSubmit}
  />
);

/** Renders a cell between two buttons, and counts the reads it makes. */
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
      inputs={[{ title: "Shipping", type: "currency", value: 1000, name: "shippingFee" }]}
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
