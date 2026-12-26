import { expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import { renderSidebar } from "../../../test/sidebar-app";
import { AppShell } from "./app-shell";

test("the homepage's picture of the sidebar lists the app's pages in its order", async () => {
  await renderSidebar();
  const page = await screen.findByRole("link", { name: "Trash" });
  const sidebar = page.closest<HTMLElement>('[data-sidebar="content"]');
  if (!sidebar) throw new Error("The sidebar has no list of pages");
  const pages = within(sidebar)
    .getAllByRole("link")
    .map((link) => link.textContent);

  const { container } = render(<AppShell>{null}</AppShell>);
  const drawn = [...container.querySelectorAll(".group-label")].flatMap((label) =>
    [...(label.parentElement?.children ?? [])].slice(1).map((row) => row.textContent),
  );
  expect(drawn).toEqual(pages);
});
