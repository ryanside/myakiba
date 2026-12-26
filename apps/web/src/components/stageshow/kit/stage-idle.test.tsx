import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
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
  cleanup();
  stopFakeTime();
  sight.restore();
});

const script: Script<object> = async (a) => {
  await a.moveCursor({ x: 80, y: 80 }, { duration: 100 });
};

test("a finished demo's cursor stays faded when the reader scrolls away and back", async () => {
  const { container } = render(
    <Stage width={400} height={200} script={script} play="once" cursor={{ at: { x: 0, y: 0 } }}>
      {() => null}
    </Stage>,
  );
  const faded = () =>
    container.querySelector<HTMLElement>(".ss-cursor")?.dataset.idle !== undefined;
  await elapse(1000);
  expect(faded()).toBe(false);
  await elapse(5000);
  expect(faded()).toBe(true);

  act(() => sight.setOnScreen(false));
  act(() => sight.setOnScreen(true));
  await elapse(5000);
  expect(faded()).toBe(true);
});
