import { spyOn } from "bun:test";
import { act } from "@testing-library/react";

/**
 * Stands in for the device's reduced-motion setting, off at first. The returned function changes it
 * and tells the media queries already open. `mock.restore()` ends it.
 */
export function stubReducedMotion() {
  let reduces = false;
  const mediaQueries = new Set<MediaQueryList>();
  const matchMedia = window.matchMedia.bind(window);
  spyOn(window, "matchMedia").mockImplementation((query) => {
    const mediaQuery = matchMedia(query);
    Object.defineProperty(mediaQuery, "matches", {
      get: () => reduces && query.includes("prefers-reduced-motion"),
    });
    mediaQueries.add(mediaQuery);
    return mediaQuery;
  });
  return (value: boolean) => {
    reduces = value;
    act(() => {
      for (const mediaQuery of mediaQueries) mediaQuery.dispatchEvent(new Event("change"));
    });
  };
}
