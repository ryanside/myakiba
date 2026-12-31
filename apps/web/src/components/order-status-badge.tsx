import type { ComponentProps } from "react";
import { STATUS_LOOKS, StatusIcon } from "@/components/order-status";
import { Badge } from "@/components/reui/badge";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

export function StatusBadge({
  status,
  size,
  className,
}: Pick<ComponentProps<typeof Badge>, "size"> & {
  readonly status: OrderStatus;
  readonly className?: string;
}) {
  return (
    <Badge variant={STATUS_LOOKS[status].badge} size={size} className={className}>
      <StatusIcon status={status} className="size-3" />
      {status}
    </Badge>
  );
}
