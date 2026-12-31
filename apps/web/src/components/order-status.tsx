import { CheckCircleIcon } from "@/components/icons/check-circle-icon";
import { ShoppingBagIcon } from "@/components/icons/shopping-bag-icon";
import { TruckIcon } from "@/components/icons/truck-icon";
import type { BadgeVariant } from "@/components/reui/badge";
import type { IconComponent } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

type StatusLook = {
  readonly icon: IconComponent;
  readonly className: string;
  readonly badge: BadgeVariant;
};

export const STATUS_LOOKS = {
  Ordered: {
    icon: ShoppingBagIcon,
    // The thin handle leaves the bag's solid body looking low beside a word, so it sits higher.
    className: "text-info-foreground! -translate-y-1/16",
    badge: "info-light",
  },
  Shipped: {
    icon: TruckIcon,
    className: "text-violet-700! dark:text-violet-400!",
    badge: "violet-light",
  },
  Owned: { icon: CheckCircleIcon, className: "text-success-foreground!", badge: "success-light" },
} satisfies Readonly<Record<OrderStatus, StatusLook>>;

export function StatusIcon({
  status,
  className,
}: {
  readonly status: OrderStatus;
  readonly className?: string;
}) {
  const { icon: Icon, className: look } = STATUS_LOOKS[status];
  // A highlighted SelectItem recolors everything inside it, the icon's own path too.
  return (
    <Icon aria-hidden="true" className={cn("size-3.5 shrink-0 *:text-inherit!", look, className)} />
  );
}

export function StatusLabel({
  status,
  iconClassName,
}: {
  readonly status: OrderStatus;
  readonly iconClassName?: string;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <StatusIcon status={status} className={iconClassName} />
      {status}
    </span>
  );
}
