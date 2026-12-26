import { expect, spyOn, test } from "bun:test";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openFileRoutes, stubFetch } from "../../../test/app-route";

const { Route: dashboardRoute } = await import("@/routes/(app)/dashboard");

test("the greeting keeps its face while the collector switches tabs, and takes a new one on the next visit", async () => {
  stubFetch(() => new Promise(() => {}));
  const random = spyOn(Math, "random").mockReturnValue(0);
  const greeting = async () => {
    const heading = await screen.findByRole("heading", { name: /^Welcome back/ });
    return heading.textContent;
  };
  const user = userEvent.setup();
  try {
    const open = () => openFileRoutes("/dashboard", [[dashboardRoute, "/dashboard", "/dashboard"]]);
    await open();
    const first = await greeting();

    random.mockReturnValue(0.5);
    await user.click(screen.getByRole("tab", { name: "Monthly" }));
    await screen.findByRole("group", { name: "Select month" });
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    expect(await greeting()).toBe(first);

    cleanup();
    await open();
    expect(await greeting()).not.toBe(first);
  } finally {
    random.mockRestore();
  }
});
