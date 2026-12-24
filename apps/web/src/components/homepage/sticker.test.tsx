import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { NameSticker } from "./sticker";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** Whether the sticker turns as the pointer passes. */
async function turns() {
  const { container } = render(<NameSticker />);
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: 300, clientY: 200 }));
  await Bun.sleep(60);
  const sticker = container.querySelector<HTMLElement>(".home-sticker");
  return (sticker?.style.getPropertyValue("--turn") ?? "") !== "";
}

test("the sticker follows the pointer", async () => {
  expect(await turns()).toBe(true);
});

test("the sticker lies still with the app's Reduce motion switch on", async () => {
  localStorage.setItem("appearance:reduceMotion", "true");
  expect(await turns()).toBe(false);
});
