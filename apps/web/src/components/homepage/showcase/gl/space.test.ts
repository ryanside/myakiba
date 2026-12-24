import { expect, test } from "bun:test";
import { ease } from "./space";

test("an ease arrives, so a shelf at rest has nothing to draw", () => {
  let at = 0;
  let frames = 0;
  while (at !== 1 && frames < 600) {
    at = ease(at, 1, 1 / 60, 5);
    frames += 1;
  }
  expect(at).toBe(1);
  expect(frames).toBeLessThan(150);
});
