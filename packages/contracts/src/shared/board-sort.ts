import * as z from "zod";

/** The order of the cards in each Dashboard board column: by that column's date, or Manual Order. */
export const boardSortSchema = z.enum(["date", "manual"]);

export type BoardSort = z.infer<typeof boardSortSchema>;
