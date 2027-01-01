import type { ReactNode } from "react";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { ImageIcon } from "@/components/icons/image-icon";
import { PackageIcon } from "@/components/icons/package-icon";
import { StarIcon } from "@/components/icons/star-icon";
import {
  CategoryLabel,
  MediaCard,
  MediaCardBody,
  MediaCardImage,
  MediaCardTitle,
} from "@/components/media-tile";
import { StatusBadge } from "@/components/order-status-badge";
import { PaymentBadge } from "@/components/orders/payment";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { formatReleasePrice } from "@/lib/locale";
import type { CalendarItem, CalendarOrder } from "@/queries/calendar";

export const PORTRAIT_CLASS_NAME = "aspect-4/5 rounded-xl";

export function CalendarItemCard({
  item,
  wishlisted,
  currency,
}: {
  readonly item: CalendarItem;
  readonly wishlisted: boolean;
  readonly currency: Currency;
}): ReactNode {
  const destination = { kind: "item", id: item.itemId, externalId: item.itemExternalId } as const;
  const price = formatReleasePrice(item.price, item.priceCurrency, currency);
  return (
    <MediaCard>
      <MediaCardImage destination={destination} title={item.title} className={PORTRAIT_CLASS_NAME}>
        <ImageThumbnail
          images={item.image ? [item.image] : []}
          title={item.title}
          fallbackIcon={<ImageIcon className="size-6 text-muted-foreground/40" />}
          className="size-full"
          loading="lazy"
        />
        {wishlisted && (
          <span className="absolute bottom-1.5 left-1.5 rounded-full bg-background p-1">
            <StarIcon className="size-3 text-yellow-400" aria-hidden="true" />
            <span className="sr-only">Wishlist</span>
          </span>
        )}
      </MediaCardImage>
      <MediaCardBody>
        <MediaCardTitle as="h3" title={item.title} destination={destination} />
        <div className="flex h-4 min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {item.category != null && <CategoryLabel category={item.category} />}
          {price && <span className="shrink-0 tabular-nums">{price}</span>}
        </div>
      </MediaCardBody>
    </MediaCard>
  );
}

export function CalendarOrderCard({
  order,
  currency,
  locale,
}: {
  readonly order: CalendarOrder;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const destination = { kind: "order", id: order.orderId } as const;
  return (
    <MediaCard>
      <MediaCardImage destination={destination} title={order.title} className={PORTRAIT_CLASS_NAME}>
        <ImageThumbnail
          images={order.images}
          title={order.title}
          fallbackIcon={<PackageIcon className="size-6 text-muted-foreground/40" />}
          className="size-full"
          loading="lazy"
        />
      </MediaCardImage>
      <MediaCardBody>
        <div className="-mr-1.5 flex flex-wrap gap-0.5">
          <StatusBadge status={order.status} size="xs" />
          <PaymentBadge paid={order.paid} size="xs" />
        </div>
        <MediaCardTitle as="h3" title={order.title} destination={destination} />
        <div className="flex min-w-0 justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate" title={order.shop || undefined}>
            {order.shop || "—"}
          </span>
          <span className="shrink-0 tabular-nums">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </span>
        </div>
        <span className="text-sm font-medium tabular-nums">
          {formatCurrencyFromMinorUnits(order.total, currency, locale)}
        </span>
      </MediaCardBody>
    </MediaCard>
  );
}
