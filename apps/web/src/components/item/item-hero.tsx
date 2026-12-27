import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import FolderAddIcon from "@hugeicons/core-free-icons/FolderAddIcon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTimeToNow } from "@/lib/date-display";
import { ItemRefreshButton } from "@/components/item/item-refresh-button";
import { ItemImageInspector } from "@/components/item/item-image-inspector";
import type { ItemDetail } from "@/components/item/types";
import { cn } from "@/lib/utils";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import { WishlistToggleButton } from "@/components/wishlist/wishlist-toggle-button";

function ItemPicture({ item }: { readonly item: ItemDetail | undefined }): ReactNode {
  if (!item) return <Skeleton className="aspect-11/15 w-48 shrink-0 rounded-xl" />;
  if (item.image) return <ItemImageInspector image={item.image} title={item.title} />;
  return (
    <div
      aria-hidden="true"
      className="animate-data-in flex aspect-11/15 w-48 shrink-0 items-center justify-center rounded-xl bg-muted/30 text-muted-foreground ring-1 ring-foreground/6"
    >
      <HugeiconsIcon icon={PackageIcon} className="size-8" />
    </div>
  );
}

export function ItemHero({
  item,
  isLoading,
  externalId,
  isRefreshPending,
  onRequestRefresh,
  isWishlisted,
}: {
  readonly item: ItemDetail | undefined;
  readonly isLoading: boolean;
  readonly externalId: number;
  readonly isRefreshPending: boolean;
  readonly onRequestRefresh: () => void;
  readonly isWishlisted: boolean;
}): ReactNode {
  if (!item && !isLoading) return null;

  return (
    <div className="flex flex-col gap-6 sm:flex-row" aria-busy={isLoading}>
      <ItemPicture item={item} />
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-3">
        {/* Nobody knows how many lines the title takes, so what is under it waits for it. */}
        <div className="w-full space-y-1.5">
          {item ? (
            <h1 className="animate-data-in text-2xl font-medium tracking-tight leading-tight">
              {item.title}
            </h1>
          ) : (
            <Skeleton className="h-7.5 w-72 max-w-full" />
          )}
          <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", !item && "invisible")}>
            <a
              href={`https://myfigurecollection.net/item/${externalId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-muted-foreground hover:underline"
            >
              myfigurecollection.net/item/{externalId}
            </a>
            <span className="flex items-center gap-1 text-xs text-muted-foreground/60">
              Updated{" "}
              {item?.updatedAt ? (
                <span className="animate-data-in inline-block min-w-16">
                  {formatRelativeTimeToNow(new Date(item.updatedAt))}
                </span>
              ) : (
                <Skeleton className="inline-block h-3 w-16" />
              )}
            </span>
          </div>
        </div>

        <div className={cn("flex flex-wrap items-center gap-2", !item && "invisible")}>
          <ItemRefreshButton
            isPending={isRefreshPending}
            onRequest={onRequestRefresh}
            disabled={isLoading}
          />
          <WishlistToggleButton
            itemId={item?.id}
            itemExternalId={externalId}
            isWishlisted={isWishlisted}
          />
          <AddToListsDialog
            targets={item ? [{ type: "item", id: item.id }] : []}
            targetTitle={item?.title ?? ""}
            renderTrigger={
              <Button variant="outline" disabled={isLoading}>
                <HugeiconsIcon icon={FolderAddIcon} data-icon="inline-start" />
                Add Item to List
              </Button>
            }
          />
        </div>
      </div>
    </div>
  );
}
