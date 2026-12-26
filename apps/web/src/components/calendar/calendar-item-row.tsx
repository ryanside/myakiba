import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import type { Currency } from "@myakiba/contracts/shared/types";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { CategoryLabel, MediaImage, ROW_LINK_CLASS_NAME } from "@/components/media-tile";
import { RecordLink } from "@/components/record-link";
import { formatReleasePrice } from "@/lib/locale";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { ReleaseItem } from "@/queries/dashboard";

type ReleaseRowItem = Pick<
  ReleaseItem,
  "itemId" | "itemExternalId" | "title" | "image" | "category" | "price" | "priceCurrency"
>;

export function CalendarItemRow({
  item,
  wishlisted = false,
  currency,
}: {
  readonly item: ReleaseRowItem;
  readonly wishlisted?: boolean;
  readonly currency: Currency;
}): ReactNode {
  const price = formatReleasePrice(item.price, item.priceCurrency, currency);
  return (
    <RecordLink
      record={{ kind: "item", id: item.itemId, externalId: item.itemExternalId }}
      className={cn(
        "flex min-w-0 items-center gap-2.5 overflow-hidden p-(--inset) [--inset:--spacing(1.5)] rounded-[calc(var(--radius-md)+var(--inset))]",
        ROW_LINK_CLASS_NAME,
      )}
    >
      <MediaImage className="size-9 rounded-md">
        <ImageThumbnail
          images={item.image ? [item.image] : []}
          title={item.title}
          fallbackIcon={
            <HugeiconsIcon icon={Image01Icon} className="size-4 text-muted-foreground" />
          }
          className="size-full"
          loading="lazy"
        />
      </MediaImage>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm leading-tight font-medium" title={item.title}>
          {item.title}
        </p>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          {item.category != null && <CategoryLabel category={item.category} />}
          {price && <span className="shrink-0 tabular-nums">{price}</span>}
          {wishlisted && (
            <span className="inline-flex shrink-0 items-center gap-1">
              <HugeiconsIcon
                icon={StarIcon}
                fill="currentColor"
                className="size-3 text-yellow-400"
                aria-hidden="true"
              />
              Wishlist
            </span>
          )}
        </div>
      </div>
    </RecordLink>
  );
}

export const CALENDAR_SKELETON_ROWS = [
  { id: "first", titleWidth: "w-36", detailWidth: "w-16" },
  { id: "second", titleWidth: "w-28", detailWidth: "w-20" },
] as const;

export interface CalendarRowSkeletonProps {
  readonly titleWidth: string;
  readonly detailWidth: string;
}

export function CalendarItemRowSkeleton({
  titleWidth,
  detailWidth,
}: CalendarRowSkeletonProps): ReactNode {
  return (
    <div className="flex min-w-0 items-center gap-2.5 overflow-hidden rounded-md p-1.5">
      <Skeleton className="size-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex h-4.5 items-center">
          <Skeleton className={cn("h-3.5 max-w-full", titleWidth)} />
        </div>
        <div className="mt-0.5 flex h-4 items-center gap-1.5">
          <Skeleton className={cn("h-3 max-w-full", detailWidth)} />
          <Skeleton className="h-3 w-12 shrink-0" />
        </div>
      </div>
    </div>
  );
}
