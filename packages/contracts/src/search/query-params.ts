import * as z from "zod";

type NonEmptyStringTuple = readonly [string, ...string[]];

/** Text a person typed, such as a Shop or a tag, can hold a comma, so a lone string is one value. */
export const stringArraySchema = z
  .union([z.array(z.string()), z.string()])
  .transform((value) => (Array.isArray(value) ? value : [value]));

const splitAtCommas = z.transform((value) => {
  if (Array.isArray(value)) {
    return value;
  }
  const stringValue = z.string().min(1).safeParse(value);
  if (stringValue.success) {
    return stringValue.data
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
  }
});

export const commaSeparatedStringArraySchema = splitAtCommas.pipe(z.array(z.string()).optional());

export function createCommaSeparatedEnumArraySchema<const TValues extends NonEmptyStringTuple>(
  values: TValues,
) {
  return splitAtCommas.pipe(z.array(z.enum(values)).optional());
}
