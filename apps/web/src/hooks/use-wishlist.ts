import type { WishlistReleaseStatus } from "@myakiba/contracts/wishlist/schema";
import { useRootedInfiniteRead } from "@/data/client";
import { moveWishlistItemsCommand, wishlist } from "@/data/resources/wishlist";
import { usePositionOrderMutation } from "@/data/position-order";
import { useToday } from "@/hooks/use-today";

export function useWishlistItemsQuery(releaseStatus: WishlistReleaseStatus) {
  const today = useToday();
  return useRootedInfiniteRead(wishlist.items, { releaseStatus, today });
}

export function useMoveWishlistItemsMutation() {
  return usePositionOrderMutation(moveWishlistItemsCommand);
}
