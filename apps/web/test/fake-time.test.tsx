import { expect, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { runOnFakeTime } from "./fake-time";

runOnFakeTime();

const soon = (work: () => void) => setTimeout(work, 40);

test("a wait lets what comes right after it happen, such as a write sent twice", async () => {
  const writes = ["first"];
  soon(() => writes.push("second"));
  await waitFor(() => expect(writes).toContain("first"));
  expect(writes).toEqual(["first", "second"]);
});

test("so does a click", async () => {
  const writes: string[] = [];
  render(
    <button type="button" onClick={() => soon(() => writes.push("late"))}>
      Save
    </button>,
  );
  await userEvent.setup({ delay: null }).click(screen.getByRole("button", { name: "Save" }));
  expect(writes).toEqual(["late"]);
});

test("two waits at once leave React working", async () => {
  render(<p>One</p>);
  await Promise.all([screen.findByText("One"), screen.findByText("One")]);
  render(<p>Two</p>);
  expect(await screen.findByText("Two")).toBeTruthy();
});
