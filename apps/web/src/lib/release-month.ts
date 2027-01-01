import type { ReleaseMonth } from "@myakiba/contracts/orders/schema";
import { presetRange } from "@/lib/date-presets";
import type { DatePreset } from "@/lib/date-presets";

export const RELEASE_MONTH_LABELS = {
  this: "This month",
  next: "Next month",
} as const satisfies Record<ReleaseMonth, DatePreset>;

export const releaseMonthRange = (releaseMonth: ReleaseMonth, today: string) =>
  presetRange(RELEASE_MONTH_LABELS[releaseMonth], today);
