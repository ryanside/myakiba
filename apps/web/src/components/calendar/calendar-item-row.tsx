import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import type { Currency } from "@myakiba/contracts/shared/types";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { CategoryLabel, MediaImage, ROW_LINK_CLASS_NAME } from "@/components/media-tile";
import { RecordLink } from "@/components/record-link";
import { formatReleasePrice } from "@/lib/locale";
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
          {item.price != null && item.price > 0 && item.priceCurrency?.trim() && (
            <span className="shrink-0 tabular-nums">
              {formatReleasePrice(item.price, item.priceCurrency, currency)}
            </span>
          )}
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
