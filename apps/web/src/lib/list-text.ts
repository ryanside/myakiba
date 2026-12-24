const grouped = (count: number): string => count.toLocaleString("en-US");

export const countOf = (count: number, noun: string): string =>
  `${grouped(count)} ${noun}${count === 1 ? "" : "s"}`;

export const capPassed = (count: number, max: number): string =>
  count > max ? ` (max ${grouped(max)})` : "";

export const filteredOutText = (count: number, noun = ""): string =>
  count > 0 ? ` · ${grouped(count)} ${noun}filtered out` : "";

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
