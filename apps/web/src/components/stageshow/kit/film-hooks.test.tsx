import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { render } from "@testing-library/react";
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
  delete window.__stageshow;
  stopFakeTime();
  sight.restore();
});

const script: Script<{ readonly label: string }> = async (a) => {
  a.mark("wait");
  await a.wait(1000);
  a.mark("change");
  a.put({ label: "after" });
};

function renderStage() {
  const { container } = render(
    <Stage width={400} height={200} initial={{ label: "before" }} script={script} play="once">
      {(s) => s.label}
    </Stage>,
  );
  const stage = container.querySelector<HTMLElement>(".ss-stage");
  if (!stage) throw new Error("The stage did not render");
  return stage;
}

test("a script names its beat on the stage, where film.mjs --at waits for it", async () => {
  const stage = renderStage();
  await elapse(500);
  expect(stage.dataset.mark).toBe("wait");
  await elapse(1000);
  expect(stage.dataset.mark).toBe("change");
  expect(stage.textContent).toBe("after");
});

test("film.mjs --slow stretches the script's time", async () => {
  window.__stageshow = { slow: 4 };
  const stage = renderStage();
  await elapse(3500);
  expect(stage.dataset.mark).toBe("wait");
  await elapse(1000);
  expect(stage.dataset.mark).toBe("change");
});

test("film.mjs --dark shows any stage in its dark theme", async () => {
  window.__stageshow = { slow: 1, theme: "dark" };
  expect(renderStage().dataset.theme).toBe("dark");
});
