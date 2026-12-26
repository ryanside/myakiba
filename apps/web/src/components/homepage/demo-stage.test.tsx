import { afterEach, beforeEach, expect, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { stubLoadedFonts, stubOnScreen } from "../../../test/stage";
import { DemoStage } from "./demos";

stubLoadedFonts();

let sight: ReturnType<typeof stubOnScreen>;
beforeEach(() => {
  sight = stubOnScreen();
});
afterEach(() => {
  cleanup();
  sight.restore();
});

test("a screen reader does not meet a demo's toast, which only plays a part", async () => {
  render(<DemoStage demo="pick" />);
  const toast = await screen.findByText("Added 1 to your collection");
  // A demo that arrives early waits in a hidden box until its place is ready.
  await waitFor(() => expect(toast.closest("[hidden]")).toBeNull());
  expect(screen.queryAllByRole("status")).toHaveLength(0);
});
