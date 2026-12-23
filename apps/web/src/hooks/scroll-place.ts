import { useElementScrollRestoration, useRouter } from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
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

function settlePlace(): void {
  if (isSettled) return;
  isSettled = true;
  Result.try(() => sessionStorage.removeItem(ROW_PLACE));
}

/** Keeps the list's place for the page's next load. */
function saveRowPlace(place: RowPlace): void {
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

type StartingPlace = {
  readonly top: number;
  /** The same place by row. */
  readonly inRows?: Omit<RowPlace, "entry"> | undefined;
};

/** Reads where the window stands when a list first shows: the place it had here, or where it is. */
function useStartingPlace(): () => StartingPlace {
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

/** Where a list goes when it first shows, and stays while its first rows load. */
class ListPlace {
  readonly #start: StartingPlace;
  #target: StartingPlace | undefined;
  /** Where the window stood when the list last put it at its place. */
  #stoodAt: number | undefined;

  constructor(start: StartingPlace) {
    this.#start = start;
    this.#target = start;
  }

  /** The place to go to. None once the list has reached it. */
  get target(): StartingPlace | undefined {
    return this.#target;
  }

  /** Says which row is at the place, so rows measured above it later do not move it. */
  setRow(inRows: StartingPlace["inRows"]): void {
    if (this.#target && !isSettled) this.#target = { ...this.#target, inRows };
  }

  /** The list scrolled the window itself, which is not the collector's own scroll. */
  scrolledBy(pixels: number): void {
    if (this.#stoodAt !== undefined) this.#stoodAt += pixels;
  }

  /**
   * The list has another layout, such as a width, so it goes to its place again. The first one can
   * be the page before its stylesheet applies, and the saved row belongs to the one after.
   */
  startAgain(): void {
    if (this.#stoodAt === undefined || !this.#target) return;
    this.#target = isSettled ? undefined : this.#start;
    this.#stoodAt = undefined;
  }

  /**
   * Keeps the list at its place while its first rows load, since a row's skeleton has another
   * height. It stops when the collector acts or anything else scrolls the window. Call it in a
   * layout effect after each render that shows rows.
   */
  hold(goToPlace: () => void): void {
    if (!this.#target) return;
    // The router can put the window back at the old pixel after the list shows.
    const own = [this.#stoodAt ?? window.scrollY, this.#target.top];
    const isMoved = own.every((y) => Math.abs(window.scrollY - y) > 1);
    if (!isMoved && (this.#stoodAt === undefined || !isSettled)) goToPlace();
    this.#stoodAt = window.scrollY;
    if (!isMoved && !isSettled) return;
    settlePlace();
    this.#target = undefined;
  }
}

/**
 * The place of a list that keeps its rows still itself. It is read before the list replaces its
 * skeleton, which can scroll the window.
 */
export function useListPlace(): RefObject<ListPlace | null> {
  // The browser's own scroll anchoring would move the rows again, also before the stylesheet
  // applies, and would follow a focused row that an edit moves.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("overflow-anchor", "none");
    return () => {
      style.removeProperty("overflow-anchor");
    };
  }, []);
  const readPlace = useStartingPlace();
  const place = useRef<ListPlace | null>(null);
  place.current ??= new ListPlace(readPlace());
  return place;
}

/** Saves the row at the window's top when the page is left. There is none above the list. */
export function useSavedPlace(
  layout: string,
  rowAtTop: () => Pick<RowPlace, "row" | "untilNext"> | undefined,
): void {
  const router = useRouter();
  const savePlace = useEffectEvent(() => {
    const row = rowAtTop();
    if (row) saveRowPlace({ entry: entryKeyOf(router.latestLocation), layout, ...row });
  });
  useEffect(() => {
    const onLeave = () => savePlace();
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  }, []);
}
