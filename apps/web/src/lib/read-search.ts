import * as z from "zod";

const rawSearch = z.looseObject({});

/**
 * Reads a page's search, so a URL typed by hand opens. A list takes a value on its own and keeps
 * the values it can read, text takes a number, and a value that still cannot be read is left out:
 * undefined, since the router keeps the raw value of a key the answer lacks.
 */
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
