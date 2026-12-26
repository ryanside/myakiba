import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Sidebar, SidebarProvider, SidebarTrigger } from "./sidebar";

afterEach(() => {
  localStorage.clear();
});

test("offcanvas sidebar links are inert only while collapsed", () => {
  const view = render(
    <SidebarProvider open={false}>
      <Sidebar>
        <a href="/orders">Orders</a>
      </Sidebar>
    </SidebarProvider>,
  );

  expect(screen.getByRole("link", { name: "Orders" }).closest("[inert]")).not.toBeNull();

  view.rerender(
    <SidebarProvider open>
      <Sidebar>
        <a href="/orders">Orders</a>
      </Sidebar>
    </SidebarProvider>,
  );

  expect(screen.getByRole("link", { name: "Orders" }).closest("[inert]")).toBeNull();
});

function renderToggleableSidebar(): HTMLElement {
  const { container } = render(
    <SidebarProvider defaultOpen>
      <Sidebar>
        <a href="/orders">Orders</a>
      </Sidebar>
      <SidebarTrigger />
    </SidebarProvider>,
  );
  const wrapper = container.querySelector<HTMLElement>("[data-slot=sidebar-wrapper]");
  if (!wrapper) throw new Error("no sidebar wrapper");
  return wrapper;
}

function sidebarState(): string | undefined {
  return document.querySelector<HTMLElement>("[data-slot=sidebar]")?.dataset.state;
}

test("the keyboard shortcut snaps the sidebar shut", () => {
  const wrapper = renderToggleableSidebar();

  fireEvent.keyDown(window, { key: "b", metaKey: true });

  expect(sidebarState()).toBe("collapsed");
  expect(Object.hasOwn(wrapper.dataset, "instant")).toBe(true);
});

test("the toggle button slides the sidebar shut", () => {
  const wrapper = renderToggleableSidebar();

  fireEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

  expect(sidebarState()).toBe("collapsed");
  expect(Object.hasOwn(wrapper.dataset, "instant")).toBe(false);
});

test("the sidebar opens the way it was left", () => {
  const toggle = () => fireEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
  const reopen = () => {
    cleanup();
    renderToggleableSidebar();
    return sidebarState();
  };
  expect(reopen()).toBe("expanded");
  toggle();
  expect(reopen()).toBe("collapsed");
  toggle();
  expect(reopen()).toBe("expanded");
});

test("a saved state the sidebar cannot read leaves it as it first was", () => {
  localStorage.setItem("sidebar:open", "half");
  renderToggleableSidebar();

  expect(sidebarState()).toBe("expanded");
});

test("the phone sidebar starts where the CSS hides the desktop one, at a width that rounds up to it", () => {
  const phone = window.matchMedia("(min-width: 0px)");
  const matchMedia = spyOn(window, "matchMedia").mockReturnValue(phone);
  try {
    renderToggleableSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

    expect(screen.getByRole("dialog", { name: "Sidebar" })).toBeTruthy();
  } finally {
    matchMedia.mockRestore();
  }
});
