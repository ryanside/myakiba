import { Result } from "better-result";
import type { ComponentProps } from "react";
import type { ListMemberGrid } from "@/components/lists/list-member-grid";
import type { WishlistItemGrid } from "@/components/wishlist/wishlist-item-grid";

const IDLE = {
  isSaving: false,
  sortingDisabled: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  onLoadMore: async () => ({ isFetchNextPageError: false }),
  onRemove: async () => Result.ok(),
  onMove: async () => Result.ok(),
} as const;

/** Everything a Wishlist grid takes but its items, their count and its view, with nothing under way. */
export const IDLE_WISHLIST_GRID = {
  ...IDLE,
  releaseStatus: "all",
  currency: "JPY",
  dateFormat: "MM/DD/YYYY",
  isPending: false,
  removingItemId: undefined,
} satisfies Partial<ComponentProps<typeof WishlistItemGrid>>;

/** Everything a List's grid takes but its members, their count and its view, with nothing under way or selected. */
export const IDLE_LIST_GRID = {
  ...IDLE,
  removingMemberIds: undefined,
  selectedIds: new Set<string>(),
  onClearSelection: () => {},
  onToggleSelection: () => {},
} satisfies Partial<ComponentProps<typeof ListMemberGrid>>;
