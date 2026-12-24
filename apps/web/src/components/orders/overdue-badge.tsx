import type { Order } from "@myakiba/contracts/orders/types";
import { ThemedBadge } from "@/components/reui/badge";
import { useToday } from "@/hooks/use-today";
import { isOverdue } from "@/lib/orders";

export function OverdueBadge({
  order,
}: {
  readonly order: Pick<Order, "status" | "releaseDate">;
}): React.JSX.Element | null {
  const today = useToday();
  return isOverdue(order, today) ? (
    <ThemedBadge variant="destructive-light">Overdue</ThemedBadge>
  ) : null;
}
