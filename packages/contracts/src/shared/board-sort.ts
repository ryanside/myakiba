import * as z from "zod";

export const boardSortSchema = z.enum(["date", "manual"]);

export type BoardSort = z.infer<typeof boardSortSchema>;
