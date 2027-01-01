import type { OrdersPageSearch } from "@myakiba/contracts/orders/schema";
import { ORDER_STATUSES, SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { PAST_PRESETS } from "@/lib/date-presets";
import type { PageFilters, QuickOption } from "@/lib/filter-fields";

const statusOption = (status: OrderStatus): QuickOption<OrdersPageSearch> => ({
  label: status,
  of: "status",
  isOn: ({ status: chosen = [] }) => chosen.includes(status),
  toggle: ({ status: chosen = [] }) => {
    const next = chosen.includes(status)
      ? chosen.filter((other) => other !== status)
      : [...chosen, status];
    return { status: next.length > 0 ? next : undefined };
  },
});

const paidOption = (label: string, paid: boolean): QuickOption<OrdersPageSearch> => ({
  label,
  isOn: (search) => search.paid === paid,
  toggle: (search) => ({ paid: search.paid === paid ? undefined : paid }),
});

const RELEASING: QuickOption<OrdersPageSearch> = {
  label: "Releasing this month",
  isOn: ({ releaseMonth }) => releaseMonth === "this",
  toggle: ({ releaseMonth }) => ({
    releaseMonth: releaseMonth === "this" ? undefined : "this",
    releaseDateStart: undefined,
    releaseDateEnd: undefined,
  }),
};

const OVERDUE: QuickOption<OrdersPageSearch> = {
  label: "Overdue",
  isOn: ({ overdue }) => overdue === true,
  toggle: ({ overdue }) => ({ overdue: overdue ? undefined : true }),
};

export const ORDERS_FILTERS: PageFilters<OrdersPageSearch> = {
  noun: "order",
  fieldGroups: [
    [
      { kind: "vocabulary", key: "shop", list: "orderShops" },
      {
        kind: "dates",
        from: "releaseDateStart",
        to: "releaseDateEnd",
        month: "releaseMonth",
        presets: ["This month", "Next month", "This year", "Next year"],
      },
      { kind: "dates", from: "orderDateStart", to: "orderDateEnd", presets: PAST_PRESETS },
      { kind: "amounts", min: "totalMin", max: "totalMax" },
    ],
    [
      {
        kind: "options",
        key: "shipMethod",
        options: SHIPPING_METHODS.map((value) => ({ value })),
      },
      { kind: "amounts", min: "shippingFeeMin", max: "shippingFeeMax" },
      { kind: "dates", from: "payDateStart", to: "payDateEnd", presets: PAST_PRESETS },
      { kind: "dates", from: "shipDateStart", to: "shipDateEnd", presets: PAST_PRESETS },
      { kind: "dates", from: "colDateStart", to: "colDateEnd", presets: PAST_PRESETS },
    ],
  ],
  quickOptions: [
    ...ORDER_STATUSES.map(statusOption),
    paidOption("Paid", true),
    paidOption("Unpaid", false),
    RELEASING,
    OVERDUE,
  ],
  withoutPills: (search) => ({
    ...search,
    status: undefined,
    paid: undefined,
    overdue: undefined,
    ...(RELEASING.isOn(search) && RELEASING.toggle(search)),
  }),
  withoutChip: (_search, cleared) => cleared,
};
