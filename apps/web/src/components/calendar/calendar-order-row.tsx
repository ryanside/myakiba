import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import { RecordLink } from "@/components/record-link";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { ROW_LINK_CLASS_NAME } from "@/components/media-tile";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { ThemedBadge } from "@/components/reui/badge";
import { getStatusVariant } from "@/lib/orders";
import { PaymentBadge } from "@/components/orders/payment";
import { cn } from "@/lib/utils";
import type { CalendarOrder } from "@/queries/calendar";

interface CalendarOrderRowProps {
  readonly order: CalendarOrder;
  readonly currency: Currency;
  readonly locale: string;
}

export function CalendarOrderRow({ order, currency, locale }: CalendarOrderRowProps): ReactNode {
  return (
    <RecordLink
      record={{ kind: "order", id: order.orderId }}
      className={cn(
        "grid grid-cols-[auto_1fr_auto] items-center gap-2.5 overflow-hidden p-(--inset) [--inset:--spacing(1.5)] rounded-[calc(var(--radius-md)+var(--inset))]",
        ROW_LINK_CLASS_NAME,
      )}
    >
      <ImageThumbnail
        images={order.images}
        title={order.title}
        fallbackIcon={<HugeiconsIcon icon={PackageIcon} className="size-4 text-muted-foreground" />}
        className="size-10 shrink-0 rounded-md"
        loading="lazy"
        showRemainingCount
      />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium leading-tight">{order.title}</p>
        <div className="mt-0.5 flex items-center gap-2.5 text-xs text-muted-foreground">
          <span className="truncate">{order.shop || "-"}</span>
          <span className="shrink-0 tabular-nums">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2 justify-self-end">
        <ThemedBadge variant={getStatusVariant(order.status)} size="sm">
          {order.status}
        </ThemedBadge>
        <PaymentBadge paid={order.paid} size="sm" />
        <span className="text-sm font-medium tabular-nums">
          {formatCurrencyFromMinorUnits(order.total, currency, locale)}
        </span>
      </div>
    </RecordLink>
  );
}
