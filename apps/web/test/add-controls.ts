import { expect } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export const click = (user: UserEvent, name: string | RegExp) =>
  user.click(screen.getByRole("button", { name }));
export const chooseOption = async (user: UserEvent, field: string, option: string) => {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
};
export const destination = (user: UserEvent, name: string) =>
  chooseOption(user, "Where these go", name);
export const pickDay = async (user: UserEvent, name: string) => {
  await user.click(screen.getByRole("button", { name }));
  const [day] = await within(await screen.findByRole("grid")).findAllByRole("button", {
    name: /15th/u,
  });
  if (day === undefined) throw new Error(`no 15th in the ${name} calendar`);
  await user.click(day);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
};
