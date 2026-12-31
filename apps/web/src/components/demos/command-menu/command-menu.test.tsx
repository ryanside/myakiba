import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { APP_COMMAND_NAVIGATION_ITEMS } from "@/lib/app-navigation";
import { stubLoadedFonts } from "../../../../test/stage";
import { CommandMenuDemo } from ".";

stubLoadedFonts();

test("the demo's Navigate list has the app's pages in its order", () => {
  const { container } = render(<CommandMenuDemo theme="dark" />);
  const titles = [...container.querySelectorAll(".mk-command-menu-item-title")].map(
    (title) => title.textContent,
  );
  expect(titles.slice(0, APP_COMMAND_NAVIGATION_ITEMS.length + 1)).toEqual([
    ...APP_COMMAND_NAVIGATION_ITEMS.map(({ title }) => title),
    "Add items",
  ]);
});
