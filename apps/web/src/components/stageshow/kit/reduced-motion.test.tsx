import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";
import { stubReducedMotion } from "../../../../test/reduced-motion";
import { stubLoadedFonts, stubOnScreen } from "../../../../test/stage";
import { Stage } from "./stage";

const setPrefersReducedMotion = stubReducedMotion();
stubLoadedFonts();
// Every stage is on screen, so one that may move starts its script at once.
let onScreen: ReturnType<typeof stubOnScreen>;

beforeEach(() => {
  localStorage.clear();
  setPrefersReducedMotion(false);
  onScreen = stubOnScreen();
});
afterEach(() => {
  cleanup();
  onScreen.restore();
});
afterAll(() => mock.restore());

type Scene = { readonly label: string };

function renderDemo(script: () => Promise<void>) {
  return render(
    <Stage<Scene>
      width={400}
      height={200}
      initial={{ label: "first frame" }}
      poster={{ label: "poster" }}
      script={script}
      play="loop"
    >
      {(s) => <p>{s.label}</p>}
    </Stage>,
  );
}

// The app reduces motion when the device asks or its own Reduce motion switch
// is on (hooks/use-appearance.ts). The demos must follow the same rule.
describe("stageshow reduced motion", () => {
  test.each([
    ["the app's switch", () => localStorage.setItem("appearance:reduceMotion", "true")],
    ["the device setting", () => setPrefersReducedMotion(true)],
  ])("a demo holds its poster and never runs its script under %s", async (_, reduceMotion) => {
    reduceMotion();
    let runs = 0;
    renderDemo(async () => {
      runs += 1;
      await new Promise<void>(() => {});
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText("poster")).toBeDefined();
    expect(screen.queryByText("first frame")).toBeNull();
    expect(runs).toBe(0);
  });

  test("a demo runs its script when motion is allowed", async () => {
    let runs = 0;
    renderDemo(async () => {
      runs += 1;
      await new Promise<void>(() => {});
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText("first frame")).toBeDefined();
    expect(runs).toBe(1);
  });
});
