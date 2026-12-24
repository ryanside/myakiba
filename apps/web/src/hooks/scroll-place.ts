import { useElementScrollRestoration, useRouter } from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { parseJson } from "@myakiba/utils/parse-json";
import { Result } from "better-result";
import * as z from "zod";

const ROW_PLACE = "myakiba:row-place";

const rowPlaceSchema = z.object({
  entry: z.string(),
  layout: z.string(),
  row: z.number(),
  pixelsToRowEnd: z.number(),
});
type RowPlace = z.infer<typeof rowPlaceSchema>;

export const entryKeyOf = (location: AnyRouter["latestLocation"]): string =>
  location.state.__TSR_key ?? location.href;

let isRestoreOver = false;

function endRestore(): void {
  if (isRestoreOver) return;
  isRestoreOver = true;
  Result.try(() => sessionStorage.removeItem(ROW_PLACE));
}

function saveRowPlace(place: RowPlace): void {
  isRestoreOver = false;
  Result.try(() => sessionStorage.setItem(ROW_PLACE, JSON.stringify(place)));
}

export function usePlaceUntilInput(): void {
  useLayoutEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, passive: true, signal: listening.signal };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(type, endRestore, options);
    }
    return () => {
      listening.abort();
      isRestoreOver = false;
    };
  }, []);
}

type StartingPlace = {
  readonly top: number;
  readonly inRows?: Omit<RowPlace, "entry"> | undefined;
};

function useStartingPlace(): () => StartingPlace {
  const { latestLocation } = useRouter();
  const saved = useElementScrollRestoration({ getElement: () => window });
  return () => {
    if (isRestoreOver) return { top: window.scrollY };
    const inRows = Result.try(() => sessionStorage.getItem(ROW_PLACE))
      .andThen((text) => parseJson(rowPlaceSchema, text ?? ""))
      .unwrapOr(null);
    return {
      top: saved?.scrollY ?? window.scrollY,
      inRows: inRows?.entry === entryKeyOf(latestLocation) ? inRows : undefined,
    };
  };
}

class ListPlace {
  readonly #start: StartingPlace;
  #target: StartingPlace | undefined;
  #stoodAt: number | undefined;

  constructor(start: StartingPlace) {
    this.#start = start;
    this.#target = start;
  }

  get target(): StartingPlace | undefined {
    return this.#target;
  }

  setRow(inRows: StartingPlace["inRows"]): void {
    if (this.#target && !isRestoreOver) this.#target = { ...this.#target, inRows };
  }

  scrolledBy(pixels: number): void {
    if (this.#stoodAt !== undefined) this.#stoodAt += pixels;
  }

  startAgain(): void {
    if (this.#stoodAt === undefined || !this.#target) return;
    this.#target = isRestoreOver ? undefined : this.#start;
    this.#stoodAt = undefined;
  }

  hold(goToPlace: () => void): void {
    if (!this.#target) return;
    // The router can put the window back at the old pixel after the list shows.
    const own = [this.#stoodAt ?? window.scrollY, this.#target.top];
    const isMoved = own.every((y) => Math.abs(window.scrollY - y) > 1);
    if (!isMoved && (this.#stoodAt === undefined || !isRestoreOver)) goToPlace();
    this.#stoodAt = window.scrollY;
    if (!isMoved && !isRestoreOver) return;
    endRestore();
    this.#target = undefined;
  }
}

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

export function useSavedPlace(
  layout: string,
  rowAtTop: () => Pick<RowPlace, "row" | "pixelsToRowEnd"> | undefined,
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
