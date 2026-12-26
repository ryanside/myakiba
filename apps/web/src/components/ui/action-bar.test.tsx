import { expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { stubResizeObserver } from "../../../test/resize-observer";
import { ActionBar, ActionBarGroup, ActionBarItem } from "./action-bar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

test("a bar wider than half a phone's screen stays on the screen", () => {
  render(<ActionBar open>Three actions</ActionBar>);
  const classes = screen.getByRole("toolbar").className.split(/\s+/u);
  // A fixed box starting at 50% is only given the other half of the screen, unless it takes its own
  // width. Then only the cap keeps it on screen, and it wraps what no longer fits.
  expect(classes).toContain("w-max");
  expect(classes).toContain("max-w-[calc(100vw-1.5rem)]");
  expect(classes).toContain("flex-wrap");
});

test("a group of actions wraps inside the bar, so its last one stays on a phone's screen", () => {
  render(
    <ActionBar open>
      <ActionBarGroup data-testid="group">Three actions</ActionBarGroup>
    </ActionBar>,
  );
  const classes = screen.getByTestId("group").className.split(/\s+/u);
  expect(classes).toContain("flex-wrap");
  expect(classes).toContain("max-w-full");
});

function BarWithPopup() {
  const [open, setOpen] = useState(true);
  return (
    <ActionBar open={open} onOpenChange={setOpen}>
      <ActionBarGroup>
        <Popover>
          <PopoverTrigger render={<ActionBarItem>Fill</ActionBarItem>} />
          <PopoverContent aria-label="Fill all">One value for every row</PopoverContent>
        </Popover>
      </ActionBarGroup>
    </ActionBar>
  );
}

test("an Escape that cancels what an input method composes leaves the bar open", () => {
  const changes: boolean[] = [];
  render(
    <ActionBar open onOpenChange={(open) => changes.push(open)}>
      Two actions
    </ActionBar>,
  );
  fireEvent.keyDown(document.body, { key: "Escape", isComposing: true });
  fireEvent.keyDown(document.body, { key: "Escape", keyCode: 229 });
  expect(changes).toEqual([]);

  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(changes).toEqual([false]);
});

test("Escape closes an item's open popup before the bar, even with focus outside the popup", async () => {
  render(<BarWithPopup />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Fill" }));
  await screen.findByRole("dialog", { name: "Fill all" });
  act(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Fill all" })).toBeNull());
  expect(screen.getByRole("toolbar")).toBeDefined();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
});

test("an open bar leaves room to scroll the end of the page above it, and takes it back out of sight", () => {
  const { body } = document;
  let contentEnd = 700;
  const resizeObserver = stubResizeObserver();
  const place = spyOn(body, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 0, contentEnd + (Number.parseFloat(body.style.paddingBottom) || 0)),
  );
  const scrollPageTo = (scrollY: number, end: number) => {
    document.documentElement.scrollTop = scrollY;
    contentEnd = end;
    fireEvent.scroll(window);
  };
  try {
    const { rerender } = render(<ActionBar open>Three actions</ActionBar>);
    Object.defineProperty(screen.getByRole("toolbar"), "offsetHeight", { value: 146 });
    resizeObserver.resize();
    expect(body.style.paddingBottom).toBe("162px");

    scrollPageTo(5000, window.innerHeight - 162);
    rerender(<ActionBar open={false}>Three actions</ActionBar>);
    expect(body.style.paddingBottom).toBe("162px");

    scrollPageTo(4900, window.innerHeight - 62);
    expect(body.style.paddingBottom).toBe("62px");
    scrollPageTo(4000, window.innerHeight + 838);
    expect(body.style.paddingBottom).toBe("");
  } finally {
    resizeObserver.restore();
    place.mockRestore();
    document.documentElement.scrollTop = 0;
  }
});

test("Tab into the bar lands on its first enabled action, also one enabled after it opened", async () => {
  const bar = (canMerge: boolean) => (
    <ActionBar open>
      <ActionBarGroup>
        <ActionBarItem disabled={!canMerge}>Merge</ActionBarItem>
        <ActionBarItem>Fill</ActionBarItem>
      </ActionBarGroup>
    </ActionBar>
  );
  const { rerender } = render(bar(false));
  rerender(bar(true));

  await userEvent.setup().tab();
  expect(document.activeElement?.textContent).toBe("Merge");
});

test("the arrow keys, Home and End go through the actions as they stand, also past one that came later", async () => {
  const bar = (canMerge: boolean) => (
    <ActionBar open>
      <ActionBarGroup>
        {canMerge && <ActionBarItem>Merge</ActionBarItem>}
        <ActionBarItem>Fill</ActionBarItem>
        <span>
          <ActionBarItem disabled>Move</ActionBarItem>
        </span>
        <ActionBarItem>Delete</ActionBarItem>
      </ActionBarGroup>
    </ActionBar>
  );
  const { rerender } = render(bar(false));
  rerender(bar(true));
  const user = userEvent.setup();
  await user.tab();

  const visited = [document.activeElement?.textContent];
  for (const key of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft", "Home", "End"]) {
    await user.keyboard(`{${key}}`);
    visited.push(document.activeElement?.textContent);
  }
  expect(visited).toEqual(["Merge", "Fill", "Delete", "Merge", "Delete", "Merge", "Delete"]);
});
