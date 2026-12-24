import { useElementScrollRestoration, useRouter } from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { useLayoutEffect } from "react";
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

export const hasRestoreEnded = (): boolean => isRestoreOver;

export function endRestore(): void {
  if (isRestoreOver) return;
  isRestoreOver = true;
  Result.try(() => sessionStorage.removeItem(ROW_PLACE));
}

export function saveRowPlace(place: RowPlace): void {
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

export type StartingPlace = {
  readonly top: number;
  readonly inRows?: Omit<RowPlace, "entry"> | undefined;
};

export function useStartingPlace(): () => StartingPlace {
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
