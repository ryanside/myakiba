import { spyOn } from "bun:test";

export function forgetLastKeyPress(): void {
  const now = spyOn(performance, "now").mockReturnValue(Number.NEGATIVE_INFINITY);
  window.dispatchEvent(new Event("keydown"));
  now.mockRestore();
}
