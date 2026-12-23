const grouped = (count: number): string => count.toLocaleString("en-US");

/** A count and its noun, such as "1,234 orders". */
export const countOf = (count: number, noun: string): string =>
  `${grouped(count)} ${noun}${count === 1 ? "" : "s"}`;

/** What a bulk action adds to its name past its cap, and nothing up to it. */
export const capPassed = (count: number, max: number): string =>
  count > max ? ` (max ${grouped(max)})` : "";

/** The end of a selection's text when the page's filters leave some of it out. */
export const filteredOutText = (count: number, noun = ""): string =>
  count > 0 ? ` · ${grouped(count)} ${noun}filtered out` : "";

/** The line under a list that loads as you scroll. `listed` is under `total` past the most ids one read answers. */
export function listSummary({
  selected,
  listed,
  total,
  noun,
}: {
  readonly selected: number;
  readonly listed: number;
  readonly total: number;
  readonly noun: string;
}): string {
  const count =
    listed < total ? `First ${grouped(listed)} of ${countOf(total, noun)}` : countOf(total, noun);
  return selected > 0 ? `${grouped(selected)} selected · ${count}` : count;
}
