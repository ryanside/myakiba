import * as z from "zod";
import { boardSortSchema } from "@myakiba/contracts/shared/board-sort";

export const monthYearQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(1900).max(9999),
});

const sort = boardSortSchema.default("date");

export const boardQuerySchema = z.object({ sort });

export const monthlyQuerySchema = monthYearQuerySchema.extend({ sort });
