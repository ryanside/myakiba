import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { elapse, stopFakeTime } from "../../../../test/fake-time";
import { stubLoadedFonts, stubOnScreen } from "../../../../test/stage";
import { ReleaseCalendarDemo } from ".";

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

test("a theme switch does not start the demo over", async () => {
  const { container, rerender } = render(<ReleaseCalendarDemo theme="dark" />);
  const month = () => container.querySelector(".mk-release-calendar-select")?.textContent;
  expect(month()).toBe("November");
  await elapse(3000);
  expect(month()).toBe("December");

  rerender(<ReleaseCalendarDemo theme="light" />);
  await elapse(100);
  expect(month()).toBe("December");
});
