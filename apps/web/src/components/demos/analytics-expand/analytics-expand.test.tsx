import { afterEach, beforeAll, expect, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { AnalyticsExpandDemo } from "./index";

beforeAll(() => {
  // happy-dom has no font loading; the stage waits for fonts before it measures.
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { status: "loaded", ready: Promise.resolve() },
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

test("the Analytics demo opens a Shop row in place, the row kind that still expands", async () => {
  localStorage.setItem("appearance:reduceMotion", "true");
  const { container } = render(<AnalyticsExpandDemo theme="dark" />);
  await act(async () => {
    await Promise.resolve();
  });

  const opened = container.querySelector(".mk-analytics-expand-for");
  expect(opened?.textContent).toBe("Items for Kumo Hobby");
  expect(container.textContent?.includes("Kaname Oyu")).toBe(false);
});
