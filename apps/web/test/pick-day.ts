import { screen, within } from "@testing-library/react/pure";
import type { UserEvent } from "@testing-library/user-event";

/** Picks a day such as "March 5th, 2026" in the calendar a date button opens. */
export async function pickDay(user: UserEvent, trigger: HTMLElement, day: string): Promise<void> {
  await user.click(trigger);
  const calendar = await screen.findByRole("grid");
  await user.click(within(calendar).getByRole("button", { name: new RegExp(day) }));
  // A Release picker closes by itself, and Escape would then close the form.
  if (trigger.getAttribute("aria-expanded") === "true") await user.keyboard("{Escape}");
}
