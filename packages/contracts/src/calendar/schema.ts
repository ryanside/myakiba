import * as z from "zod";

export const CALENDAR_VIEWS = ["items", "orders"] as const;

export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export const CALENDAR_FIRST_YEAR = 1900;

const dayNumberSchema = z.coerce.number().int().min(1).max(31);

const dayNumberArraySchema = z
  .union([z.array(dayNumberSchema), dayNumberSchema])
  .transform((value) => {
    const list = Array.isArray(value) ? value : [value];
    const unique = [...new Set(list)];
    return unique.toSorted((a, b) => a - b);
  });

export const calendarSearchSchema = z.object({
  view: z.enum(CALENDAR_VIEWS).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(CALENDAR_FIRST_YEAR).max(9999).optional(),
  days: dayNumberArraySchema.optional(),
  paid: z.boolean().optional(),
  wishlist: z.boolean().optional(),
});

export type CalendarSearch = z.infer<typeof calendarSearchSchema>;

export const calendarMonthSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(CALENDAR_FIRST_YEAR).max(9999),
});

export const calendarMoneyQuerySchema = calendarMonthSchema.extend({
  paid: z.stringbool().optional(),
});

export const calendarQuerySchema = calendarMoneyQuerySchema.extend({
  view: z.enum(CALENDAR_VIEWS),
});

export const calendarMonthsQuerySchema = z.object({
  view: z.enum(CALENDAR_VIEWS),
  paid: z.stringbool().optional(),
  wishlist: z.stringbool().optional(),
});

export const MONTH_COVERS = 4;

export type CalendarMonthSummary = {
  readonly year: number;
  readonly month: number;
  readonly count: number;
  readonly images: readonly string[];
};

export type CalendarMonth = z.infer<typeof calendarMonthSchema>;
export type CalendarMoneyQuery = z.infer<typeof calendarMoneyQuerySchema>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;
export type CalendarMonthsQuery = z.infer<typeof calendarMonthsQuerySchema>;
