import * as z from "zod";

const rawSearch = z.looseObject({});

export function readSearch<Schema extends z.ZodObject>(
  filters: Schema,
  search: z.infer<typeof rawSearch>,
): z.output<Schema> {
  const read = filters.safeParse(search);
  if (read.success) return read.data;
  const readable = Object.entries(search).map(([key, value]) => {
    const listed = [value]
      .flat()
      .map(String)
      .filter((item) => filters.safeParse({ [key]: [item] }).success);
    const spellings = [value, String(value), ...(listed.length > 0 ? [listed] : [])];
    return [key, spellings.find((spelled) => filters.safeParse({ [key]: spelled }).success)];
  });
  return filters.parse(Object.fromEntries(readable));
}
