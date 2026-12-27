import * as z from "zod";
import { RELEASE_DATE_PRECISIONS } from "./constants";

export const releaseDateSchema = z
  .strictObject({
    start: z.iso.date(),
    precision: z.enum(RELEASE_DATE_PRECISIONS),
  })
  .refine(({ start, precision }) => precision !== "month" || start.endsWith("-01"), {
    message: "A month starts on the 1st",
    path: ["start"],
  })
  .refine(({ start, precision }) => precision !== "year" || start.slice(5) === "01-01", {
    message: "A year starts on January 1",
    path: ["start"],
  });

export type ReleaseDate = z.infer<typeof releaseDateSchema>;

export function latestReleaseDate(values: readonly (ReleaseDate | null)[]): ReleaseDate | null {
  let latest: ReleaseDate | null = null;
  for (const value of values) {
    if (value === null) continue;
    if (
      latest === null ||
      value.start > latest.start ||
      (value.start === latest.start &&
        RELEASE_DATE_PRECISIONS.indexOf(value.precision) >
          RELEASE_DATE_PRECISIONS.indexOf(latest.precision))
    ) {
      latest = value;
    }
  }
  return latest;
}

export function releaseDateOnDay(start: string | null): ReleaseDate | null {
  return start === null ? null : { start, precision: "day" };
}

export function releaseDateKey(date: ReleaseDate): string {
  return `${date.start} ${date.precision}`;
}
