import type { Category } from "@myakiba/contracts/shared/types";

const CATEGORY_COLOR_MAP = {
  Accessories: "var(--mfc-category-accessories)",
  "Action/Dolls": "var(--mfc-category-action-dolls)",
  Prepainted: "var(--mfc-category-prepainted)",
  "Garage Kits": "var(--mfc-category-garage-kits)",
  "Model Kits": "var(--mfc-category-model-kits)",
  Trading: "var(--mfc-category-trading)",
  Apparel: "var(--mfc-category-apparel)",
  Dishes: "var(--mfc-category-dishes)",
  "Hanged up": "var(--mfc-category-hanged-up)",
  Linens: "var(--mfc-category-linens)",
  Misc: "var(--mfc-category-misc)",
  Plushes: "var(--mfc-category-plushes)",
  Stationeries: "var(--mfc-category-stationeries)",
  "On Walls": "var(--mfc-category-on-walls)",
  Books: "var(--mfc-category-books)",
  Music: "var(--mfc-category-music)",
  Video: "var(--mfc-category-video)",
  Games: "var(--mfc-category-games)",
  Software: "var(--mfc-category-software)",
} satisfies Readonly<Record<Category, string>>;

export function getCategoryColor(category: Category | null | undefined): string {
  if (!category) {
    return "var(--muted-foreground)";
  }

  return CATEGORY_COLOR_MAP[category];
}
