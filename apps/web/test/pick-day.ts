import { screen, within } from "@testing-library/react/pure";
import type { UserEvent } from "@testing-library/user-event";

export async function pickDay(user: UserEvent, trigger: HTMLElement, day: string): Promise<void> {
  await user.click(trigger);
  const calendar = await screen.findByRole("grid");
  await user.click(within(calendar).getByRole("button", { name: new RegExp(day) }));
  if (trigger.getAttribute("aria-expanded") === "true") await user.keyboard("{Escape}");
}
