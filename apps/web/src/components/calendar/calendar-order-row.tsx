import type { ReactNode } from "react";
import { PackageIcon } from "@/components/icons/package-icon";
import { RecordLink } from "@/components/record-link";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { ROW_LINK_CLASS_NAME } from "@/components/media-tile";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { StatusBadge } from "@/components/order-status-badge";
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
        fallbackIcon={<PackageIcon className="size-4 text-muted-foreground" />}
        className="size-10 shrink-0 rounded-md"
        loading="lazy"
        showRemainingCount
      />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{order.title}</p>
        <div className="flex items-center gap-2.5 text-xs/5 text-muted-foreground">
          <span className="truncate">{order.shop || "-"}</span>
          <span className="shrink-0 tabular-nums">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </span>
        </div>
      </div>
      <div className="flex flex-col items-end">
        <span className="text-sm font-medium tabular-nums">
          {formatCurrencyFromMinorUnits(order.total, currency, locale)}
        </span>
        <div className="flex items-center gap-1">
          <StatusBadge status={order.status} size="sm" />
          <PaymentBadge paid={order.paid} size="sm" />
        </div>
      </div>
    </RecordLink>
  );
}
