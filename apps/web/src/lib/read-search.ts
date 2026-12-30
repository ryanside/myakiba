import * as z from "zod";

const rawSearch = z.looseObject({});

export function readSearch<Schema extends z.ZodObject>(
  filters: Schema,
  search: z.infer<typeof rawSearch>,
): z.output<Schema> {
  const read = filters.safeParse(search);
  if (read.success) return read.data;
  const readable = Object.entries(search).map(([key, value]) => {
    const items = [value].flat();
    const listed = items.map(String).filter((item) => filters.safeParse({ [key]: [item] }).success);
    const list = listed.length > 0 ? [listed] : [];
    const single = [...items, ...items.map(String)];
    const spellings = Array.isArray(value)
      ? [value, ...list, ...single]
      : [value, ...single, ...list];
    return [key, spellings.find((spelled) => filters.safeParse({ [key]: spelled }).success)];
  });
  return filters.parse(Object.fromEntries(readable));
}
