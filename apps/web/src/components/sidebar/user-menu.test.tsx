import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { MonitorIcon } from "@/components/icons/monitor-icon";
import { MoonIcon } from "@/components/icons/moon-icon";
import { SunIcon } from "@/components/icons/sun-icon";
import { UserIcon } from "@/components/icons/user-icon";
import type { IconComponent } from "@/lib/icons";
import type { Session } from "@/lib/session";
import { ThemeProvider } from "next-themes";
import UserMenu from "./user-menu";
import { signedInSession } from "../../../test/session";

afterEach(() => {
  localStorage.removeItem("theme");
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = "";
});

function renderUserMenu(user: Partial<NonNullable<Session>["user"]> = {}) {
  const session = signedInSession({ user });
  const root = createRootRoute({
    component: () => (
      <>
        <UserMenu session={session} />
        <Outlet />
      </>
    ),
  });
  const home = createRoute({ getParentRoute: () => root, path: "/" });
  const settings = createRoute({
    getParentRoute: () => root,
    path: "/settings",
    component: () => <h1>Settings</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([home, settings]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return router;
}

const pathsIn = (root: Element) =>
  [...root.querySelectorAll("path")].map((path) => path.getAttribute("d"));
const pathsOf = (Icon: IconComponent) => pathsIn(render(<Icon />).container);

test("the account menu holds Settings and Sign out, and no Profile", async () => {
  const router = renderUserMenu();

  fireEvent.click(await screen.findByRole("button", { name: "Account menu" }));
  const items = await screen.findAllByRole("menuitem");
  expect(items.map((item) => item.textContent)).toEqual(["Settings", "Sign out"]);

  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  await screen.findByRole("heading", { name: "Settings" });
  expect(router.state.location.pathname).toBe("/settings");
});

test("the account menu shows the username and not the email", async () => {
  renderUserMenu({ username: "mikufan", email: "mikufan@example.com" });

  fireEvent.click(await screen.findByRole("button", { name: "Account menu" }));
  const menu = await screen.findByRole("menu");
  within(menu).getByText("mikufan");
  expect(within(menu).queryByText("mikufan@example.com")).toBeNull();
});

test("the account button shows the username's first letter when there is no photo", async () => {
  renderUserMenu({ username: "mikufan" });

  const button = await screen.findByRole("button", { name: "Account menu" });
  expect(button.textContent).toBe("M");
});

test("the account button keeps the letter while the photo has not loaded", async () => {
  renderUserMenu({ username: "mikufan", image: "https://example.com/missing.png" });

  const button = await screen.findByRole("button", { name: "Account menu" });
  expect(button.textContent).toBe("M");
});

test("the account button shows the photo once it has loaded", async () => {
  const BrowserImage = window.Image;
  window.Image = class extends BrowserImage {
    override get src() {
      return "";
    }
    override set src(_: string) {
      queueMicrotask(() => this.onload?.(new Event("load")));
    }
  };
  try {
    renderUserMenu({ username: "mikufan", image: "https://example.com/photo.png" });
    const button = await screen.findByRole("button", { name: "Account menu" });
    await waitFor(() =>
      expect(button.querySelector("img")?.getAttribute("src")).toBe(
        "https://example.com/photo.png",
      ),
    );
    expect(button.textContent).toBe("");
  } finally {
    window.Image = BrowserImage;
  }
});

test("the account button shows a person when there is no username", async () => {
  renderUserMenu({ username: null });

  const button = await screen.findByRole("button", { name: "Account menu" });
  expect(button.textContent).toBe("");
  expect(pathsIn(button)).toEqual(pathsOf(UserIcon));
});

test.each([
  { name: "Light", value: "light", initial: "dark" },
  { name: "Dark", value: "dark", initial: "light" },
  { name: "System", value: "system", initial: "dark" },
])(
  "the account menu's $name theme option sets the theme and keeps the menu open",
  async ({ name, value, initial }) => {
    localStorage.setItem("theme", initial);
    renderUserMenu();

    const button = await screen.findByRole("button", { name: "Account menu" });
    fireEvent.click(button);
    const themes = await screen.findByRole("group", { name: "Theme" });
    const option = within(themes).getByRole("menuitemradio", { name });
    expect(option.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(option);

    expect(option.getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem("theme")).toBe(value);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  },
);

test.each([
  { key: "Enter", press: "{Enter}" },
  { key: "Space", press: " " },
])(
  "arrow keys go from Settings through the themes to Sign out, and $key picks a theme with the menu open",
  async ({ press }) => {
    localStorage.setItem("theme", "light");
    renderUserMenu();
    const user = userEvent.setup();

    const button = await screen.findByRole("button", { name: "Account menu" });
    button.focus();
    await user.keyboard("{ArrowDown}");
    const settings = await screen.findByRole("menuitem", { name: "Settings" });
    await waitFor(() => expect(document.activeElement).toBe(settings));

    const visited: (string | null)[] = [];
    for (let step = 0; step < 4; step++) {
      await user.keyboard("{ArrowDown}");
      const focused = document.activeElement;
      visited.push(focused?.getAttribute("aria-label") ?? focused?.textContent ?? null);
    }
    expect(visited).toEqual(["Light", "Dark", "System", "Sign out"]);

    await user.keyboard(`{ArrowUp}{ArrowUp}${press}`);
    const dark = screen.getByRole("menuitemradio", { name: "Dark" });
    expect(document.activeElement).toBe(dark);
    expect(dark.getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(button.getAttribute("aria-expanded")).toBe("true");
  },
);

test("Left and Right move between the account menu's themes and stop at the ends", async () => {
  renderUserMenu();
  const user = userEvent.setup();
  const button = await screen.findByRole("button", { name: "Account menu" });
  button.focus();
  await user.keyboard("{ArrowDown}");
  const settings = await screen.findByRole("menuitem", { name: "Settings" });
  await waitFor(() => expect(document.activeElement).toBe(settings));
  await user.keyboard("{ArrowDown}");

  const visited: (string | null | undefined)[] = [];
  for (const key of ["Left", "Right", "Right", "Right", "Left"]) {
    await user.keyboard(`{Arrow${key}}`);
    visited.push(document.activeElement?.getAttribute("aria-label"));
  }
  expect(visited).toEqual(["Light", "Dark", "System", "System", "Dark"]);

  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Sign out" }));
});

test("each account menu theme option shows its own icon", async () => {
  renderUserMenu();

  fireEvent.click(await screen.findByRole("button", { name: "Account menu" }));

  const options = await screen.findAllByRole("menuitemradio");
  expect(
    options.map((option) => ({
      name: option.getAttribute("aria-label"),
      paths: pathsIn(option),
    })),
  ).toEqual([
    { name: "Light", paths: pathsOf(SunIcon) },
    { name: "Dark", paths: pathsOf(MoonIcon) },
    { name: "System", paths: pathsOf(MonitorIcon) },
  ]);
});
