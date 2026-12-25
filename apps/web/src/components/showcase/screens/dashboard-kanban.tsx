import { addMonths, format, max, setDate, startOfMonth, subDays } from "date-fns";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  KURISU,
  MADOKA,
  MIKU_BIRTHDAY,
  MIKU_BLUE_ARCHIVE,
  MIKU_ORANGE,
  MIKU_RACING,
  MIKU_SHAOHUA,
  MIKU_V3,
  MIKU_WEDDING,
  SAYA,
  SOEJIMA,
  TETO,
} from "@/components/demos/items";
import type { DemoItem } from "@/components/demos/items";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { cn } from "@/lib/utils";

type OrderDates = {
  readonly release: Date | null;
  readonly ordered: Date | null;
  readonly payment: Date | null;
  readonly shipped: Date | null;
  readonly collected: Date | null;
};

type KanbanOrder = {
  readonly title: string;
  readonly shop: string;
  readonly items: readonly DemoItem[];
  readonly fees: number;
  readonly paid: boolean;
  readonly dates: OrderDates | null;
};

type KanbanColumn = {
  readonly title: string;
  readonly color: string;
  readonly scope: string;
  readonly count: string | null;
  readonly orders: readonly KanbanOrder[];
};

const DATE_LABELS = [
  ["release", "Release"],
  ["ordered", "Ordered"],
  ["payment", "Payment"],
  ["shipped", "Shipped"],
  ["collected", "Collected"],
] as const satisfies readonly (readonly [keyof OrderDates, string])[];

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const totalOf = ({ items, fees }: KanbanOrder): number =>
  items.reduce((sum, item) => sum + item.cents, fees);

function columnsAt(now: Date): readonly KanbanColumn[] {
  /** A day in the month `offset` months from now. */
  const on = (offset: number, day: number) => setDate(addMonths(startOfMonth(now), offset), day);
  /** A day this month, `days` before today but never before the month began. */
  const recent = (days: number) => max([startOfMonth(now), subDays(now, days)]);
  const none = { release: null, ordered: null, payment: null, shipped: null, collected: null };

  return [
    {
      title: "Ordered",
      color: "bg-info",
      scope: `Overdue or releasing by the end of ${format(addMonths(now, 2), "LLLL")}`,
      count: "9 of 27",
      orders: [
        {
          title: "Miku preorders",
          shop: "AmiAmi",
          items: [MIKU_BIRTHDAY, MIKU_SHAOHUA, MIKU_BLUE_ARCHIVE, MIKU_V3],
          fees: 0,
          paid: false,
          dates: { ...none, release: on(0, 26), ordered: on(-9, 14) },
        },
        {
          title: "Racing Miku",
          shop: "Good Smile Online Shop",
          items: [MIKU_RACING],
          fees: 0,
          paid: false,
          dates: null,
        },
      ],
    },
    {
      title: "Shipped",
      color: "bg-violet-500",
      scope: "On its way",
      count: null,
      orders: [
        {
          title: "Kurisu, Madoka + Saya",
          shop: "Solaris Japan",
          items: [KURISU, MADOKA, SAYA],
          fees: 3840,
          paid: true,
          dates: {
            ...none,
            release: on(0, 1),
            ordered: on(-1, 8),
            payment: on(-1, 9),
            shipped: recent(2),
          },
        },
      ],
    },
    {
      title: "Owned",
      color: "bg-success",
      scope: "Collected in the last 30 days",
      count: null,
      orders: [
        {
          title: "Soejima art book + Teto",
          shop: "Mandarake",
          items: [SOEJIMA, TETO],
          fees: 850,
          paid: true,
          dates: {
            release: on(-4, 20),
            ordered: on(-3, 27),
            payment: on(-3, 27),
            shipped: subDays(now, 24),
            collected: subDays(now, 12),
          },
        },
        {
          title: "Wedding + Orange Blossom Miku",
          shop: "HobbyLink Japan",
          items: [MIKU_WEDDING, MIKU_ORANGE],
          fees: 2700,
          paid: true,
          dates: null,
        },
      ],
    },
  ];
}

/** The card's Paid checkbox, as PaidCheckbox draws it. */
function PaidBox({ paid }: { readonly paid: boolean }) {
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
        paid
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input dark:bg-input/30",
      )}
    >
      {paid ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-3.5" /> : null}
    </span>
  );
}

function DateRows({ paid, dates }: { readonly paid: boolean; readonly dates: OrderDates }) {
  return (
    <div className="-mx-1.5 flex flex-col">
      <div className="flex items-center justify-between gap-2 px-1.5 py-1">
        <span className="shrink-0 text-xs font-medium text-muted-foreground">Paid</span>
        <PaidBox paid={paid} />
      </div>
      {DATE_LABELS.map(([field, label]) => {
        const date = dates[field];
        return (
          <div key={field}>
            <span className="inline-flex h-auto w-full shrink-0 items-center justify-between gap-2 rounded border border-transparent px-1.5 py-1 text-left text-sm font-normal whitespace-nowrap text-foreground">
              <span className="shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
              <span
                className={cn(
                  "text-xs tabular-nums",
                  date === null ? "text-muted-foreground" : "text-foreground",
                )}
              >
                {date === null ? "—" : format(date, "MM/dd/yyyy")}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OrderCard({ order }: { readonly order: KanbanOrder }) {
  return (
    <div className="relative rounded-(--radius-outer) border border-(--tile-edge) bg-card p-3 shadow-[0_1px_1px_oklch(0_0_0/0.03)] [--inset:calc(--spacing(3)+1px)] [--radius-outer:var(--radius-xl)] dark:shadow-none">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <ImageThumbnail
            images={order.items.map((item) => item.small)}
            title={order.title}
            fallbackIcon={null}
            className="size-12 shrink-0 rounded-inner [&_img]:outline [&_img]:outline-black/10 dark:[&_img]:outline-white/10"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="line-clamp-1 text-sm leading-tight font-medium">{order.title}</span>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">{order.shop}</span>
              <span className="ml-auto shrink-0 font-medium text-foreground tabular-nums">
                {usd.format(totalOf(order) / 100)}
              </span>
            </div>
          </div>
        </div>
        {order.dates === null ? null : <DateRows paid={order.paid} dates={order.dates} />}
      </div>
    </div>
  );
}

export function OrderKanban({ now }: { readonly now: Date }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[1.0625rem] font-medium tracking-tight">In progress</h2>
      <div className="grid grid-cols-3 gap-3">
        {columnsAt(now).map((column) => (
          <div key={column.title} className="flex flex-col">
            <header className="flex flex-col gap-1 px-0.5 pb-2">
              <div className="flex min-h-5 items-center gap-2">
                <div className={cn("size-2 rounded-full", column.color)} />
                <h2 className="text-sm font-medium">{column.title}</h2>
                {column.count === null ? null : (
                  <>
                    <span className="ml-auto text-xs text-muted-foreground">View all</span>
                    <span className="relative inline-flex h-5 w-fit min-w-5 shrink-0 items-center justify-center gap-1 rounded-sm border border-border bg-transparent px-1.5 py-0.25 text-xs leading-none font-medium whitespace-nowrap tabular-nums dark:bg-input/32">
                      {column.count}
                    </span>
                  </>
                )}
              </div>
              <p className="min-h-4 text-xs text-muted-foreground">{column.scope}</p>
            </header>
            <div className="flex flex-col gap-2 p-0.5">
              {column.orders.map((order) => (
                <OrderCard key={order.title} order={order} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
