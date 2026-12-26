const grouped = (count: number): string => count.toLocaleString("en-US");

export const countOf = (count: number, noun: string): string =>
  `${grouped(count)} ${noun}${count === 1 ? "" : "s"}`;

export function formatCount(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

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

/** What a closed menu shows for the options picked in it. */
export function multiSelectDisplay(
  items: readonly string[] | undefined,
  placeholder: string,
): string {
  if (!items || items.length === 0) return placeholder;
  if (items.length === 1) return items[0] ?? placeholder;
  return `${items.length} selected`;
}
