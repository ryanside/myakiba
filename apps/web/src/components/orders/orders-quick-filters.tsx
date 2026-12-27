import { useOrdersFilters } from "@/hooks/use-orders";
import { ORDER_STATUSES } from "@myakiba/contracts/shared/constants";
import type { OrdersPageSearch } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { QuickFilterChips } from "../quick-filter-chips";

const PAID_CHIPS = { Paid: true, Unpaid: false } as const;
type PaidChip = keyof typeof PAID_CHIPS;
const RELEASING_CHIP = "Releasing this month";
const OVERDUE = "Overdue";
const CHIPS = [...ORDER_STATUSES, "Paid", "Unpaid", RELEASING_CHIP, OVERDUE] as const;

const isStatus = (chip: string): chip is OrderStatus =>
  ORDER_STATUSES.some((status) => status === chip);
const isPaidChip = (chip: string): chip is PaidChip => chip in PAID_CHIPS;

function paidChipOf(paid: boolean | undefined): PaidChip | undefined {
  if (paid === undefined) return undefined;
  return paid ? "Paid" : "Unpaid";
}

function newlyPressedPaidChip(
  pressed: readonly PaidChip[],
  current: PaidChip | undefined,
): PaidChip | undefined {
  return pressed.find((chip) => chip !== current) ?? pressed[0];
}

/** The filters no pressed quick filter shows, so pressing one adds no chip and moves nothing. */
export function withoutQuickFilters(filters: OrdersPageSearch): OrdersPageSearch {
  return {
    ...filters,
    status: undefined,
    paid: undefined,
    overdue: undefined,
    releaseMonth: filters.releaseMonth === "this" ? undefined : filters.releaseMonth,
  };
}

export function OrdersQuickFilters(): React.ReactElement {
  const { filters, setFilters } = useOrdersFilters();
  const statuses = filters.status ?? [];
  const current = paidChipOf(filters.paid);
  const releasing = filters.releaseMonth === "this";
  const overdue = filters.overdue === true;
  const selected = [
    ...statuses,
    ...(current ? [current] : []),
    ...(releasing ? [RELEASING_CHIP] : []),
    ...(overdue ? [OVERDUE] : []),
  ];

  return (
    <QuickFilterChips
      options={CHIPS}
      selected={selected}
      onChange={(chips) => {
        const nextStatuses = chips.filter(isStatus);
        const paidChip = newlyPressedPaidChip(chips.filter(isPaidChip), current);
        const nextReleasing = chips.includes(RELEASING_CHIP);
        const nextOverdue = chips.includes(OVERDUE);
        setFilters({
          status: nextStatuses.length > 0 ? nextStatuses : undefined,
          paid: paidChip === undefined ? undefined : PAID_CHIPS[paidChip],
          ...(nextReleasing !== releasing && {
            releaseMonth: nextReleasing ? "this" : undefined,
            releaseDateStart: undefined,
            releaseDateEnd: undefined,
          }),
          ...(nextOverdue !== overdue && { overdue: nextOverdue ? true : undefined }),
        });
      }}
    />
  );
}
