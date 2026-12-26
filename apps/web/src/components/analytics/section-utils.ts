import { ENTRY_CATEGORIES } from "@myakiba/contracts/shared/constants";
import { CHART_COLORS } from "@/lib/chart-colors";

const SECTION_DISPLAY_ORDER: readonly string[] = [
  ...ENTRY_CATEGORIES.map((category) => category.toLowerCase()),
  "shops",
  "scales",
];

export function sectionLabel(sectionName: string): string {
  return sectionName.charAt(0).toUpperCase() + sectionName.slice(1);
}

export function sectionGradientColor(sectionName: string): string {
  const sectionIndex = SECTION_DISPLAY_ORDER.indexOf(sectionName);
  return CHART_COLORS[sectionIndex % CHART_COLORS.length] ?? CHART_COLORS[0];
}
