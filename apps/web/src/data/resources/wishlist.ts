import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { WISHLIST_PAGE_SIZE } from "@myakiba/contracts/wishlist/schema";
import type { WishlistReleaseStatus } from "@myakiba/contracts/wishlist/schema";
import { app } from "@/lib/treaty-client";
import type { getItem } from "@/queries/item";
import type { InferOk, Result } from "better-result";
import { call } from "../api";
import type { ApiFailure } from "../api";
import { defineCommand, offsetAfterLoaded, rootedInfiniteRead } from "../client";
import { positionOrderCommand } from "../position-order";
import { items } from "./item";

type ItemQueryData = InferOk<Awaited<ReturnType<typeof getItem>>>;

type ItemsInput = { readonly releaseStatus: WishlistReleaseStatus; readonly today: string };

type Membership = {
  readonly itemId: string;
  readonly itemExternalId: number | null;
  readonly wishlisted: boolean;
};

export const wishlist = {
  items: rootedInfiniteRead("wishlist", {
    // The server filters by today only for the dated views. Keying All by day would
    // refetch it at midnight and drop a move that is still saving.
    key: ({ releaseStatus, today }: ItemsInput) =>
      [
        "wishlist",
        "items",
        releaseStatus === "all" ? { releaseStatus } : { releaseStatus, today },
      ] as const,
    loadPage: ({ releaseStatus, today }, offset) =>
      call(
        app.api.wishlist.get({
          query: { limit: WISHLIST_PAGE_SIZE, offset, releaseStatus, today },
        }),
        { fallback: "Failed to load Wishlist", empty: "Failed to load Wishlist" },
      ),
    nextOffset: offsetAfterLoaded,
    staleTime: 30_000,
  }),
};

export type WishlistPage = NonNullable<Awaited<ReturnType<typeof app.api.wishlist.get>>["data"]>;

export const setWishlistMembership = defineCommand({
  invalidates: ["wishlist", "commandSearch"],
  failureToast: ({ wishlisted }: Membership) => ({
    title: wishlisted ? "Failed to add to Wishlist" : "Failed to remove from Wishlist",
  }),
  persist: async ({ itemId, wishlisted }: Membership) => {
    const item = app.api.wishlist({ itemId });
    const written: Result<unknown, ApiFailure> = wishlisted
      ? await call(item.put(), { fallback: "Failed to add to Wishlist" })
      : await call(item.delete(), { fallback: "Failed to remove from Wishlist" });
    return written.map((): void => undefined);
  },
  saved: async (queryClient, { itemExternalId, wishlisted }) => {
    if (itemExternalId === null) return;
    await queryClient.cancelQueries({ queryKey: items.detail.key(itemExternalId), exact: true });
    queryClient.setQueryData<ItemQueryData>(items.detail.key(itemExternalId), (current) =>
      current ? { ...current, isWishlisted: wishlisted } : current,
    );
    await queryClient.invalidateQueries({
      queryKey: items.detail.key(itemExternalId),
      exact: true,
      refetchType: "none",
    });
  },
});

export const moveWishlistItemsCommand = positionOrderCommand({
  family: "wishlist",
  queryKey: ["wishlist", "items", { releaseStatus: "all" }],
  additionalInvalidations: [
    { queryKey: ["wishlist", "items", { releaseStatus: "upcoming" }] },
    { queryKey: ["wishlist", "items", { releaseStatus: "released" }] },
  ],
  persist: (intent: PositionOrderInput) =>
    call(app.api.wishlist.order.patch({ ...intent, movedIds: [...intent.movedIds] }), {
      fallback: "Failed to save Wishlist order",
    }),
  failureTitle: "Failed to save Wishlist order",
});
