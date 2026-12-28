import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, render } from "@testing-library/react";
import { elapse, stopFakeTime } from "../../../../test/fake-time";
import { stubLoadedFonts, stubOnScreen } from "../../../../test/stage";
import { Stage } from "./stage";
import type { Script } from "./act";

stubLoadedFonts();

let sight: ReturnType<typeof stubOnScreen>;
beforeEach(() => {
  jest.useFakeTimers();
  sight = stubOnScreen();
});
afterEach(() => {
  stopFakeTime();
  sight.restore();
});

const pressed = (stage: Element) =>
  stage.querySelector<HTMLElement>(".ss-cursor")?.dataset.pressed !== undefined;

const press: Script<object> = (a) => a.click();
const drag: Script<object> = (a) => a.drag({ x: 80, y: 80 });

test.each([
  { name: "press", script: press },
  { name: "drag", script: drag },
])(
  "a demo that leaves the screen and returns at once keeps the $name its new run started",
  async ({ script }) => {
    const { container } = render(
      <Stage width={400} height={200} script={script} play="once" cursor={{ at: { x: 0, y: 0 } }}>
        {() => null}
      </Stage>,
    );
    await elapse(10);
    expect(pressed(container)).toBe(true);

    await act(async () => {
      sight.setOnScreen(false);
      sight.setOnScreen(true);
    });
    expect(pressed(container)).toBe(true);
  },
);
