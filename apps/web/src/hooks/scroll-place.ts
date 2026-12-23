import { useElementScrollRestoration, useRouter } from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { useLayoutEffect } from "react";
import { parseJson } from "@myakiba/utils/parse-json";
import { Result } from "better-result";
import * as z from "zod";

const ROW_PLACE = "myakiba:row-place";

/**
 * The window's place in a list. A reload forgets the height of every row, so the same pixel
 * would show another row.
 */
const rowPlaceSchema = z.object({
  entry: z.string(),
  layout: z.string(),
  /** The row at the window's top. */
  row: z.number(),
  /** Pixels from the window's top down to where that row ends. */
  untilNext: z.number(),
});
type RowPlace = z.infer<typeof rowPlaceSchema>;

export const entryKeyOf = (location: AnyRouter["latestLocation"]): string =>
  location.state.__TSR_key ?? location.href;

/** Whether the window stands where the collector put it, so no saved place may move it. */
let isSettled = false;

export const isPlaceSettled = (): boolean => isSettled;

export function settlePlace(): void {
  if (isSettled) return;
  isSettled = true;
  Result.try(() => sessionStorage.removeItem(ROW_PLACE));
}

/** Keeps the list's place for the page's next load. */
export function saveRowPlace(place: RowPlace): void {
  isSettled = false;
  Result.try(() => sessionStorage.setItem(ROW_PLACE, JSON.stringify(place)));
}

/** The place this history entry had waits for the page's list, unless the collector acts first. */
export function usePlaceUntilInput(): void {
  useLayoutEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, passive: true, signal: listening.signal };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(type, settlePlace, options);
    }
    return () => {
      listening.abort();
      isSettled = false;
    };
  }, []);
}

export type StartingPlace = {
  readonly top: number;
  /** The same place by row. */
  readonly inRows?: Omit<RowPlace, "entry"> | undefined;
};

/** Reads where the window stands when a list first shows: the place it had here, or where it is. */
export function useStartingPlace(): () => StartingPlace {
  const { latestLocation } = useRouter();
  const saved = useElementScrollRestoration({ getElement: () => window });
  return () => {
    if (isSettled) return { top: window.scrollY };
    const inRows = Result.try(() => sessionStorage.getItem(ROW_PLACE))
      .andThen((text) => parseJson(rowPlaceSchema, text ?? ""))
      .unwrapOr(null);
    return {
      top: saved?.scrollY ?? window.scrollY,
      inRows: inRows?.entry === entryKeyOf(latestLocation) ? inRows : undefined,
    };
  };
}
