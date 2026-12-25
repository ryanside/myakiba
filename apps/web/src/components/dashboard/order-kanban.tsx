import { useDndContext } from "@dnd-kit/core";
import { HugeiconsIcon } from "@hugeicons/react";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import * as React from "react";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Frame, FrameHeader, FrameTitle } from "@/components/reui/frame";
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban";
import type { KanbanMoveEvent } from "@/components/reui/kanban";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { PopoverReleaseDateCell } from "@/components/cells/popover-release-date-cell";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { formatDateOnlyForDisplay, formatReleaseDate } from "@/lib/date-display";
import { ORDER_STATUSES } from "@myakiba/contracts/shared/constants";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat, OrderStatus } from "@myakiba/contracts/shared/types";
import { useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import {
  moveKanbanOrderCommand,
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
  withCardWrite,
} from "@/data/resources/dashboard";
import type { Beside, Board, CardWrite } from "@/data/resources/dashboard";
import { ORDER_EDITS } from "@/data/resources/orders";
import { useInputsSinceOldestWaiting } from "@/data/waiting-inputs";
import type { OrderDateChange, OrderDateField } from "@/queries/orders";
import type { DashboardKanbanOrder } from "@/queries/dashboard";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { TILE_HOVER_CLASS_NAME, TILE_SURFACE_CLASS_NAME } from "@/components/media-tile";
import { RecordLink } from "@/components/record-link";
import { Link, useElementScrollRestoration } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { ORDER_STATUS_COLORS } from "@/lib/orders";
import { OverdueBadge } from "@/components/orders/overdue-badge";
import { PaidCheckbox } from "@/components/orders/payment";
import { getCurrencyLocale } from "@/lib/locale";
import Loader from "../loader";

interface OrdersKanbanProps {
  orders: readonly DashboardKanbanOrder[];
  columnTotals: Readonly<Record<OrderStatus, number>>;
  ordersPages: Readonly<Record<OrderStatus, OrderFilters>>;
  scopes?: Readonly<Record<OrderStatus, string>>;
  orderedWithNoReleaseDate?: number;
  isLoading: boolean;
  currency: Currency;
  dateFormat: DateFormat;
}

type OrderColumns = Record<OrderStatus, DashboardKanbanOrder[]>;

interface BoardView {
  readonly columns: OrderColumns;
  readonly cutCounts: Readonly<Record<OrderStatus, number>>;
}

type KanbanColumnMetadata = Record<OrderStatus, { readonly title: string; readonly color: string }>;

const COLUMNS = {
  Ordered: { title: "Ordered", color: ORDER_STATUS_COLORS.Ordered },
  Shipped: { title: "Shipped", color: ORDER_STATUS_COLORS.Shipped },
  Owned: { title: "Owned", color: ORDER_STATUS_COLORS.Owned },
} satisfies KanbanColumnMetadata;

const DATE_FIELDS: readonly { readonly field: OrderDateField; readonly label: string }[] = [
  { field: "releaseDate", label: "Release" },
  { field: "orderDate", label: "Ordered" },
  { field: "paymentDate", label: "Payment" },
  { field: "shippingDate", label: "Shipped" },
  { field: "collectionDate", label: "Collected" },
];

/** The cards a column draws with the page. The later ones follow without holding it up. */
const FIRST_CARDS = 4;
const NO_CARDS: readonly DashboardKanbanOrder[] = [];

const inStatus = (orders: readonly DashboardKanbanOrder[], status: OrderStatus) =>
  orders.filter((order) => order.status === status);

function viewOf({ orders, columnTotals }: Board): BoardView {
  const columns = {
    Ordered: inStatus(orders, "Ordered"),
    Shipped: inStatus(orders, "Shipped"),
    Owned: inStatus(orders, "Owned"),
  };
  return {
    columns,
    cutCounts: {
      Ordered: columnTotals.Ordered - columns.Ordered.length,
      Shipped: columnTotals.Shipped - columns.Shipped.length,
      Owned: columnTotals.Owned - columns.Owned.length,
    },
  };
}

function besideOf(column: readonly DashboardKanbanOrder[], index: number): Beside | null {
  const above = column[index - 1];
  if (above) return { anchorId: above.orderId, placement: "after" };
  const below = column[index + 1];
  return below ? { anchorId: below.orderId, placement: "before" } : null;
}

function dateOf(order: DashboardKanbanOrder, field: OrderDateField): OrderDateChange {
  return field === "releaseDate"
    ? { field, date: order.releaseDate ?? null }
    : { field, date: order[field] ?? null };
}

interface OrderCardProps extends Omit<
  React.ComponentProps<typeof KanbanItem>,
  "value" | "children"
> {
  order: DashboardKanbanOrder;
  currency: Currency;
  dateFormat: DateFormat;
  asHandle?: boolean;
  onDateChange: (orderId: string, change: OrderDateChange) => Saving;
  onPaidChange: (orderId: string, paid: boolean) => Saving;
}

function Card({
  order,
  currency,
  dateFormat,
  asHandle,
  onDateChange,
  onPaidChange,
  ...props
}: OrderCardProps) {
  const locale = getCurrencyLocale(currency);

  const content = (
    <div
      className={cn(
        "animate-data-in relative rounded-(--radius-outer) p-3 [--radius-outer:var(--radius-xl)]",
        "[--inset:calc(--spacing(3)+1px)]",
        TILE_SURFACE_CLASS_NAME,
        TILE_HOVER_CLASS_NAME,
        "shadow-[0_1px_1px_oklch(0_0_0/0.03)] dark:shadow-none",
      )}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <ImageThumbnail
            images={order.itemImages.slice(0, 4)}
            title={order.title}
            fallbackIcon={
              <HugeiconsIcon icon={PackageIcon} className="size-4 text-muted-foreground" />
            }
            className="size-12 shrink-0 rounded-inner [&_img]:pointer-events-none [&_img]:outline [&_img]:outline-black/10 dark:[&_img]:outline-white/10"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <RecordLink
              record={{ kind: "order", id: order.orderId }}
              draggable={false}
              className="line-clamp-1 text-sm leading-tight font-medium [-webkit-touch-callout:none] hover:underline"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {order.title}
            </RecordLink>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <OverdueBadge order={order} />
              {order.shop ? (
                <span className="truncate" title={order.shop}>
                  {order.shop}
                </span>
              ) : null}
              <span className="ml-auto shrink-0 font-medium tabular-nums text-foreground">
                {formatCurrencyFromMinorUnits(order.total, currency, locale)}
              </span>
            </div>
          </div>
        </div>

        <div
          className="-mx-1.5 flex flex-col"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div className="flex cursor-default items-center justify-between gap-2 px-1.5 py-1">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">Paid</span>
            <PaidCheckbox
              label={`${order.title} paid`}
              paid={order.paid}
              onPaidChange={(paid) => onPaidChange(order.orderId, paid)}
            />
          </div>
          {DATE_FIELDS.map(({ field, label }) => {
            const current = dateOf(order, field);
            const shown =
              current.field === "releaseDate"
                ? current.date && formatReleaseDate(current.date, dateFormat)
                : current.date && formatDateOnlyForDisplay(current.date, dateFormat);
            const triggerButton = (
              <Button
                type="button"
                variant="ghost"
                className="press-none h-auto w-full justify-between gap-2 rounded px-1.5 py-1 text-left font-normal"
              >
                <span className="shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    shown ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {shown || "—"}
                </span>
              </Button>
            );

            const DateCell =
              current.field === "releaseDate" ? (
                <PopoverReleaseDateCell
                  value={current.date}
                  dateFormat={dateFormat}
                  orderId={order.orderId}
                  onSubmit={(date) => onDateChange(order.orderId, { field: "releaseDate", date })}
                  trigger={triggerButton}
                />
              ) : (
                <PopoverDatePickerCell
                  value={current.date}
                  dateFormat={dateFormat}
                  onSubmit={(date) => onDateChange(order.orderId, { field: current.field, date })}
                  trigger={triggerButton}
                />
              );

            return <React.Fragment key={field}>{DateCell}</React.Fragment>;
          })}
        </div>
      </div>
    </div>
  );

  return (
    <KanbanItem value={order.orderId} {...props}>
      {asHandle ? <KanbanItemHandle>{content}</KanbanItemHandle> : content}
    </KanbanItem>
  );
}

const OrderCard = React.memo(Card);

interface OrderColumnProps {
  readonly columnId: OrderStatus;
  readonly orders: readonly DashboardKanbanOrder[];
  readonly cutCount: number;
  readonly ordersPage: OrderFilters;
  readonly scope?: string;
  readonly withNoReleaseDate: number;
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
  readonly isOverlay?: boolean;
  readonly onDateChange: (orderId: string, change: OrderDateChange) => Saving;
  readonly onPaidChange: (orderId: string, paid: boolean) => Saving;
}

function ColumnBody({
  orders,
  cutCount,
  isLoading,
  currency,
  dateFormat,
  asHandle,
  onDateChange,
  onPaidChange,
}: Pick<
  OrderColumnProps,
  "orders" | "cutCount" | "isLoading" | "currency" | "dateFormat" | "onDateChange" | "onPaidChange"
> & {
  readonly asHandle: boolean;
}) {
  if (isLoading) return <Loader className="justify-start pt-4" />;
  if (orders.length === 0) {
    return (
      <p className="flex min-h-24 items-center justify-center rounded-lg border border-dashed border-foreground/10 px-3 text-center text-xs text-muted-foreground">
        {cutCount > 0 ? "Nothing due yet" : "No orders"}
      </p>
    );
  }
  return (
    <ColumnCards
      orders={orders}
      currency={currency}
      dateFormat={dateFormat}
      asHandle={asHandle}
      onDateChange={onDateChange}
      onPaidChange={onPaidChange}
    />
  );
}

function ColumnCards({
  orders,
  ...card
}: Omit<OrderCardProps, "order"> & { readonly orders: readonly DashboardKanbanOrder[] }) {
  // Back to a page left scrolled heads for the card it was left on, which may be a later one.
  const leftAt = useElementScrollRestoration({ getElement: () => window });
  const late = React.useDeferredValue(
    NO_CARDS,
    leftAt?.scrollY ? NO_CARDS : orders.slice(FIRST_CARDS),
  );
  // Rows of one height keep a later card's empty place as tall as the cards, at any text size.
  return (
    <div className="grid auto-rows-fr grid-cols-1 gap-2">
      {orders.map((order) =>
        late.some(({ orderId }) => orderId === order.orderId) ? (
          <div key={order.orderId} aria-hidden="true" />
        ) : (
          <OrderCard key={order.orderId} order={order} {...card} />
        ),
      )}
    </div>
  );
}

function OrderColumn({
  columnId,
  orders,
  cutCount,
  ordersPage,
  scope,
  withNoReleaseDate,
  isLoading,
  currency,
  dateFormat,
  isOverlay,
  onDateChange,
  onPaidChange,
}: OrderColumnProps) {
  const col = COLUMNS[columnId];

  return (
    <KanbanColumn value={columnId} className="snap-start">
      <Frame variant="ghost" spacing="sm" className="h-full min-h-0">
        <FrameHeader className="flex flex-col gap-1 px-0.5 pt-0">
          <div className="flex min-h-5 items-center gap-2">
            <div className={cn("size-2 rounded-full", col.color)} />
            <FrameTitle>{col.title}</FrameTitle>
            {cutCount > 0 ? (
              <>
                <Link
                  to="/orders"
                  search={ordersPage}
                  aria-label={`View all ${col.title} orders`}
                  className="ml-auto text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  View all
                </Link>
                <Badge variant="outline" size="sm" className="animate-data-in tabular-nums">
                  {orders.length} of {orders.length + cutCount}
                </Badge>
              </>
            ) : null}
          </div>
          {scope === undefined ? null : (
            <p className="min-h-4 text-xs text-muted-foreground sm:max-xl:min-h-8">{scope}</p>
          )}
        </FrameHeader>
        <KanbanColumnContent value={columnId} className="flex flex-1 flex-col gap-2 p-0.5">
          <ColumnBody
            orders={orders}
            cutCount={cutCount}
            isLoading={isLoading}
            currency={currency}
            dateFormat={dateFormat}
            asHandle={!isOverlay}
            onDateChange={onDateChange}
            onPaidChange={onPaidChange}
          />
        </KanbanColumnContent>
        {withNoReleaseDate > 0 ? (
          <p className="px-0.5 pt-2 text-center text-xs text-muted-foreground tabular-nums">
            {withNoReleaseDate} {withNoReleaseDate === 1 ? "has" : "have"} no release date
          </p>
        ) : null}
      </Frame>
    </KanbanColumn>
  );
}

/** Reads dnd-kit's own state, since a card flicked and let go in one instant never ends its drag. */
function HoldTracker({ onHoldChange }: { readonly onHoldChange: (held: boolean) => void }) {
  const held = useDndContext().active !== null;
  const changed = React.useEffectEvent(onHoldChange);
  React.useEffect(() => changed(held), [held]);
  return null;
}

export default function OrderKanban({
  orders,
  columnTotals,
  ordersPages,
  scopes,
  orderedWithNoReleaseDate = 0,
  isLoading,
  currency,
  dateFormat,
}: OrdersKanbanProps) {
  const waiting = useInputsSinceOldestWaiting<CardWrite | object>(ORDER_EDITS);
  const board = React.useMemo(
    () =>
      viewOf(
        waiting
          .filter((input): input is CardWrite => "orderId" in input)
          .reduce<Board>(withCardWrite, { orders: [...orders], columnTotals }),
      ),
    [waiting, orders, columnTotals],
  );
  const [held, setHeld] = React.useState<BoardView | null>(null);
  const { columns, cutCounts } = held ?? board;

  const statusWrite = useResourceMutation(updateKanbanOrderStatusCommand);
  const placeWrite = useResourceMutation(moveKanbanOrderCommand);
  const dateWrite = useResourceMutation(updateKanbanOrderDateCommand);
  const paidWrite = useResourceMutation(updateKanbanOrderPaidCommand);
  const latest = React.useRef({ dateWrite, paidWrite });
  React.useLayoutEffect(() => {
    latest.current = { dateWrite, paidWrite };
  });
  const changeDate = React.useCallback<OrderCardProps["onDateChange"]>(
    (orderId, change) => latest.current.dateWrite.run({ orderId, change }),
    [],
  );
  const changePaid = React.useCallback<OrderCardProps["onPaidChange"]>(
    (orderId, paid) => latest.current.paidWrite.run({ orderId, paid }),
    [],
  );

  const handleMove = async ({
    event,
    activeContainer,
    activeIndex,
    overContainer,
    overIndex,
    columns: dropped,
  }: KanbanMoveEvent<DashboardKanbanOrder, OrderStatus>): Promise<void> => {
    const column = dropped[overContainer];
    const drop = {
      orderId: String(event.active.id),
      above: column.slice(0, overIndex).map(({ orderId }) => orderId),
    };
    const beside = besideOf(column, overIndex);
    if (activeContainer !== overContainer) {
      await statusWrite.run({ ...drop, status: overContainer, beside });
    } else if (beside && activeIndex !== overIndex) {
      await placeWrite.run({ ...drop, beside });
    }
  };

  return (
    <Kanban
      value={columns}
      onValueChange={(next) => setHeld({ columns: next, cutCounts })}
      onMove={handleMove}
      onRelease={() => setHeld(null)}
      getItemValue={(item) => item.orderId}
      className="-mx-4 flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 flex-col overflow-x-auto overflow-y-hidden px-4 sm:mx-0 sm:snap-none sm:px-0"
    >
      <HoldTracker onHoldChange={(isHeld) => setHeld(isHeld ? board : null)} />
      <KanbanBoard className="min-h-0 flex-1 grid-cols-[repeat(3,85%)] gap-3 sm:min-w-[720px] sm:grid-cols-3">
        {ORDER_STATUSES.map((columnId) => (
          <OrderColumn
            key={columnId}
            columnId={columnId}
            orders={columns[columnId]}
            cutCount={cutCounts[columnId]}
            ordersPage={ordersPages[columnId]}
            scope={scopes?.[columnId]}
            withNoReleaseDate={columnId === "Ordered" ? orderedWithNoReleaseDate : 0}
            isLoading={isLoading}
            currency={currency}
            dateFormat={dateFormat}
            onDateChange={changeDate}
            onPaidChange={changePaid}
          />
        ))}
      </KanbanBoard>
      <KanbanOverlay className="rounded-md border-2 border-dashed bg-muted/10" />
    </Kanban>
  );
}
