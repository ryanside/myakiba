import { useDndContext } from "@dnd-kit/core";
import { HugeiconsIcon } from "@hugeicons/react";
import { PackageIcon } from "@hugeicons/core-free-icons";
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
import { functionalUpdate } from "@tanstack/react-table";
import { Result } from "better-result";
import { useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import {
  updateKanbanOrderDateCommand,
  updateKanbanOrderPaidCommand,
  updateKanbanOrderStatusCommand,
} from "@/data/resources/dashboard";
import type { OrderDateChange, OrderDateField } from "@/queries/orders";
import type { DashboardKanbanOrder } from "@/queries/dashboard";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { TILE_HOVER_CLASS_NAME, TILE_SURFACE_CLASS_NAME } from "@/components/media-tile";
import { RecordLink } from "@/components/record-link";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { ORDER_STATUS_COLORS } from "@/lib/orders";
import { PaidCheckbox } from "@/components/orders/payment";
import { getCurrencyLocale } from "@/lib/locale";
import { Skeleton } from "../ui/skeleton";
import Loader from "../loader";

/** The Orders page that lists every Order of a column, and how many it lists. */
interface OrdersPageLink {
  readonly search: OrderFilters;
  readonly count: number;
}

interface OrdersKanbanProps {
  orders: readonly DashboardKanbanOrder[];
  /** How many Orders belong in each column, with the ones the server cut. */
  columnTotals: Readonly<Record<OrderStatus, number>>;
  ordersPages: Readonly<Record<OrderStatus, OrdersPageLink>>;
  ordersUpdatedAt: number;
  isLoading: boolean;
  currency: Currency;
  dateFormat: DateFormat;
}

interface OrderColumns {
  Ordered: DashboardKanbanOrder[];
  Shipped: DashboardKanbanOrder[];
  Owned: DashboardKanbanOrder[];
}
type OrderColumnsUpdate = React.SetStateAction<OrderColumns>;
interface OrdersSnapshot {
  readonly columns: OrderColumns;
  // An equal refetch keeps the same orders array, so the fetch time is what makes it a new snapshot.
  readonly fetchedAt: number;
}
interface StatusMutationVariables {
  readonly orderId: string;
  readonly status: OrderStatus;
  readonly previousStatus: OrderStatus;
  readonly previousIndex: number;
  readonly targetIndex: number;
}

interface DateMutationVariables {
  readonly orderId: string;
  readonly change: OrderDateChange;
  readonly previous: OrderDateChange;
}

type PaymentFields = Pick<DashboardKanbanOrder, "paid">;

interface PaidMutationVariables {
  readonly orderId: string;
  readonly paid: boolean;
}

interface PendingPaidMutations {
  readonly mutations: PaidMutationVariables[];
  persisted: PaymentFields;
}

interface PendingStatusMutations {
  readonly mutations: StatusMutationVariables[];
  persistedStatus: OrderStatus;
  persistedIndex: number;
  lastMutationSucceeded: boolean;
}

interface PendingDateMutations {
  readonly mutations: DateMutationVariables[];
  readonly persistedDates: Map<OrderDateField, OrderDateChange>;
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

function withDateUpdate(
  order: DashboardKanbanOrder,
  change: OrderDateChange,
): DashboardKanbanOrder {
  switch (change.field) {
    case "releaseDate":
      return { ...order, releaseDate: change.date };
    case "orderDate":
      return { ...order, orderDate: change.date };
    case "paymentDate":
      return { ...order, paymentDate: change.date };
    case "shippingDate":
      return { ...order, shippingDate: change.date };
    case "collectionDate":
      return { ...order, collectionDate: change.date };
  }
}

function columnsReducer(columns: OrderColumns, update: OrderColumnsUpdate): OrderColumns {
  return functionalUpdate(update, columns);
}

function withPendingOrders(
  incomingOrders: readonly DashboardKanbanOrder[],
  currentOrders: readonly DashboardKanbanOrder[],
  pendingOrderIds: ReadonlySet<string>,
): DashboardKanbanOrder[] {
  const orders = incomingOrders.filter((order) => !pendingOrderIds.has(order.orderId));
  currentOrders.forEach((order, index) => {
    if (!pendingOrderIds.has(order.orderId)) return;
    const orderIdsAbove = new Set(currentOrders.slice(0, index).map((above) => above.orderId));
    const slot = orders.findLastIndex((candidate) => orderIdsAbove.has(candidate.orderId)) + 1;
    orders.splice(slot, 0, order);
  });
  return orders;
}

function orderIdsIn(columns: OrderColumns): Set<string> {
  return new Set(
    ORDER_STATUSES.flatMap((columnId) => columns[columnId].map((order) => order.orderId)),
  );
}

function sameOrders(
  left: readonly DashboardKanbanOrder[],
  right: readonly DashboardKanbanOrder[],
): boolean {
  return left.length === right.length && left.every((order, index) => order === right[index]);
}

export function reconcileOrderColumns(
  current: OrderColumns,
  incoming: OrderColumns,
  pendingOrderIds: ReadonlySet<string>,
): OrderColumns {
  const next = { ...current };
  let changed = false;
  const currentOrderIds = orderIdsIn(current);
  const incomingOrderIds = orderIdsIn(incoming);
  const maskedOrderIds = new Set(
    [...pendingOrderIds].filter(
      (orderId) => currentOrderIds.has(orderId) && incomingOrderIds.has(orderId),
    ),
  );

  for (const columnId of ORDER_STATUSES) {
    const currentOrders = current[columnId];
    const incomingOrders = withPendingOrders(incoming[columnId], currentOrders, maskedOrderIds);
    const incomingById = new Map(incomingOrders.map((order) => [order.orderId, order]));
    const refreshedOrders = currentOrders.flatMap((order) => {
      const incomingOrder = incomingById.get(order.orderId);
      return incomingOrder ? [incomingOrder] : [];
    });

    const reconciledOrders =
      refreshedOrders.length === incomingOrders.length ? refreshedOrders : incomingOrders;
    if (sameOrders(reconciledOrders, currentOrders)) continue;
    next[columnId] = reconciledOrders;
    changed = true;
  }

  return changed ? next : current;
}

function moveOrderToStatus(
  columns: OrderColumns,
  orderId: string,
  status: OrderStatus,
  targetIndex: number,
  restorePosition: boolean,
): OrderColumns {
  let currentStatus: OrderStatus | null = null;
  let currentIndex = -1;

  for (const columnId of ORDER_STATUSES) {
    const orders = columns[columnId];
    const index = orders.findIndex((order) => order.orderId === orderId);
    if (index === -1) continue;

    currentStatus = columnId;
    currentIndex = index;
    break;
  }

  if (currentStatus === null) return columns;
  if (currentStatus === status && !restorePosition) return columns;

  const nextCurrentOrders = [...columns[currentStatus]];
  const [order] = nextCurrentOrders.splice(currentIndex, 1);
  if (order === undefined) return columns;
  const targetOrders = currentStatus === status ? nextCurrentOrders : [...columns[status]];
  const insertionIndex = Math.max(0, Math.min(targetIndex, targetOrders.length));
  targetOrders.splice(insertionIndex, 0, order);

  return {
    ...columns,
    [currentStatus]: currentStatus === status ? targetOrders : nextCurrentOrders,
    [status]: targetOrders,
  };
}

function updateOrderInColumns(
  columns: OrderColumns,
  orderId: string,
  update: (order: DashboardKanbanOrder) => DashboardKanbanOrder,
): OrderColumns {
  for (const columnId of ORDER_STATUSES) {
    const orders = columns[columnId];
    const index = orders.findIndex((order) => order.orderId === orderId);
    const order = orders[index];
    if (order === undefined) continue;

    const nextOrders = [...orders];
    nextOrders[index] = update(order);
    return { ...columns, [columnId]: nextOrders };
  }

  return columns;
}

function updateOrderDateInColumns(
  columns: OrderColumns,
  orderId: string,
  change: OrderDateChange,
): OrderColumns {
  return updateOrderInColumns(columns, orderId, (order) => withDateUpdate(order, change));
}

function dateOf(order: DashboardKanbanOrder, field: OrderDateField): OrderDateChange {
  return field === "releaseDate"
    ? { field, date: order.releaseDate ?? null }
    : { field, date: order[field] ?? null };
}

async function drainMutationQueue<T>(
  mutations: T[],
  mutate: (variables: T) => Saving,
  recordResult: (variables: T, succeeded: boolean) => void,
  finalize: () => Promise<void>,
): Promise<void> {
  let variables = mutations.shift();
  while (variables) {
    const saved = await mutate(variables);
    recordResult(variables, saved.isOk());

    variables = mutations.shift();
  }

  await finalize();
}

interface OrderCardProps extends Omit<
  React.ComponentProps<typeof KanbanItem>,
  "value" | "children"
> {
  order: DashboardKanbanOrder;
  currency: Currency;
  dateFormat: DateFormat;
  asHandle?: boolean;
  onDateChange: (orderId: string, change: OrderDateChange) => void;
  onPaidChange: (orderId: string, paid: boolean) => void;
}

function OrderCard({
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
              className="line-clamp-1 text-sm leading-tight font-medium hover:underline"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {order.title}
            </RecordLink>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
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

        <div className="-mx-1.5 flex flex-col">
          <div
            className="flex cursor-default items-center justify-between gap-2 px-1.5 py-1"
            onPointerDown={(e) => e.stopPropagation()}
          >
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
                  onSubmit={async (date) => {
                    onDateChange(order.orderId, { field: "releaseDate", date });
                    return Result.ok();
                  }}
                  trigger={triggerButton}
                />
              ) : (
                <PopoverDatePickerCell
                  value={current.date}
                  dateFormat={dateFormat}
                  onSubmit={async (date) => {
                    onDateChange(order.orderId, { field: current.field, date });
                    return Result.ok();
                  }}
                  trigger={triggerButton}
                />
              );

            return (
              <div key={field} onPointerDown={(e) => e.stopPropagation()}>
                {DateCell}
              </div>
            );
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

interface OrderColumnProps {
  readonly columnId: OrderStatus;
  readonly orders: readonly DashboardKanbanOrder[];
  readonly cutCount: number;
  readonly ordersPage: OrdersPageLink;
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
  readonly isOverlay?: boolean;
  readonly onDateChange: (orderId: string, change: OrderDateChange) => void;
  readonly onPaidChange: (orderId: string, paid: boolean) => void;
}

function ColumnBody({
  orders,
  isLoading,
  currency,
  dateFormat,
  asHandle,
  onDateChange,
  onPaidChange,
}: Pick<
  OrderColumnProps,
  "orders" | "isLoading" | "currency" | "dateFormat" | "onDateChange" | "onPaidChange"
> & {
  readonly asHandle: boolean;
}) {
  if (isLoading) return <Loader className="justify-start pt-4" />;
  if (orders.length === 0) {
    return (
      <p className="flex min-h-24 items-center justify-center rounded-lg border border-dashed border-foreground/10 px-3 text-center text-xs text-muted-foreground">
        No orders
      </p>
    );
  }
  return orders.map((order) => (
    <OrderCard
      key={order.orderId}
      order={order}
      currency={currency}
      dateFormat={dateFormat}
      asHandle={asHandle}
      onDateChange={onDateChange}
      onPaidChange={onPaidChange}
    />
  ));
}

function OrderColumn({
  columnId,
  orders,
  cutCount,
  ordersPage,
  isLoading,
  currency,
  dateFormat,
  isOverlay,
  onDateChange,
  onPaidChange,
}: OrderColumnProps) {
  const col = COLUMNS[columnId];

  return (
    <KanbanColumn value={columnId}>
      <Frame variant="ghost" spacing="sm" className="h-full min-h-0">
        <FrameHeader className="flex flex-row items-center gap-2 px-0.5 pt-0">
          <div className={cn("size-2 rounded-full", col.color)} />
          <FrameTitle>{col.title}</FrameTitle>
          <Badge variant="outline" size="sm" className="ml-auto tabular-nums">
            {isLoading ? (
              <Skeleton className="size-2" />
            ) : (
              <span className="animate-data-in">{orders.length + cutCount}</span>
            )}
          </Badge>
        </FrameHeader>
        {cutCount > 0 ? (
          <div className="flex flex-wrap justify-between gap-x-3 px-0.5 pb-2 text-xs text-muted-foreground tabular-nums">
            <span>{cutCount} more not shown</span>
            <Link
              to="/orders"
              search={ordersPage.search}
              className="text-foreground hover:underline"
            >
              View {ordersPage.count} {col.title} orders
            </Link>
          </div>
        ) : null}
        <KanbanColumnContent value={columnId} className="flex flex-1 flex-col gap-2 p-0.5">
          <ColumnBody
            orders={orders}
            isLoading={isLoading}
            currency={currency}
            dateFormat={dateFormat}
            asHandle={!isOverlay}
            onDateChange={onDateChange}
            onPaidChange={onPaidChange}
          />
        </KanbanColumnContent>
      </Frame>
    </KanbanColumn>
  );
}

function HeldOrderTracker({
  onHeldOrderChange,
}: {
  readonly onHeldOrderChange: (orderId: string | null) => void;
}) {
  const heldId = useDndContext().active?.id;
  React.useEffect(() => {
    onHeldOrderChange(heldId === undefined ? null : String(heldId));
  }, [heldId, onHeldOrderChange]);
  return null;
}

function OrderKanbanBoard({
  snapshot,
  columnTotals,
  ordersPages,
  isLoading,
  currency,
  dateFormat,
}: Omit<OrdersKanbanProps, "orders" | "ordersUpdatedAt"> & {
  snapshot: OrdersSnapshot;
}) {
  const [columns, setColumns] = React.useReducer(columnsReducer, snapshot.columns);
  const pendingStatusMutationsRef = React.useRef(new Map<string, PendingStatusMutations>());
  const pendingDateMutationsRef = React.useRef(new Map<string, PendingDateMutations>());
  const pendingPaidMutationsRef = React.useRef(new Map<string, PendingPaidMutations>());
  const snapshotRef = React.useRef(snapshot);
  const heldOrderIdRef = React.useRef<string | null>(null);
  const reconcileWithSnapshot = React.useCallback((): void => {
    const localOrderIds = new Set([
      ...pendingStatusMutationsRef.current.keys(),
      ...pendingDateMutationsRef.current.keys(),
      ...pendingPaidMutationsRef.current.keys(),
    ]);
    if (heldOrderIdRef.current !== null) localOrderIds.add(heldOrderIdRef.current);
    setColumns((current) =>
      reconcileOrderColumns(current, snapshotRef.current.columns, localOrderIds),
    );
  }, []);
  const setHeldOrderId = React.useCallback(
    (orderId: string | null): void => {
      heldOrderIdRef.current = orderId;
      reconcileWithSnapshot();
    },
    [reconcileWithSnapshot],
  );

  React.useEffect((): void => {
    snapshotRef.current = snapshot;
    reconcileWithSnapshot();
  }, [snapshot, reconcileWithSnapshot]);

  const statusWrite = useResourceMutation(updateKanbanOrderStatusCommand);
  const dateWrite = useResourceMutation(updateKanbanOrderDateCommand);
  const paidWrite = useResourceMutation(updateKanbanOrderPaidCommand);

  const enqueueStatusMutation = React.useCallback(
    (variables: StatusMutationVariables) => {
      const existingQueue = pendingStatusMutationsRef.current.get(variables.orderId);
      if (existingQueue) {
        existingQueue.mutations.push(variables);
        return;
      }

      const queue: PendingStatusMutations = {
        mutations: [variables],
        persistedStatus: variables.previousStatus,
        persistedIndex: variables.previousIndex,
        lastMutationSucceeded: false,
      };
      pendingStatusMutationsRef.current.set(variables.orderId, queue);

      void drainMutationQueue(
        queue.mutations,
        async (pendingVariables) => {
          if (queue.persistedStatus === pendingVariables.previousStatus) {
            queue.persistedIndex = pendingVariables.previousIndex;
          }

          return statusWrite.run(pendingVariables);
        },
        (persistedVariables, succeeded) => {
          queue.lastMutationSucceeded = succeeded;
          if (!succeeded) return;

          queue.persistedStatus = persistedVariables.status;
          queue.persistedIndex = persistedVariables.targetIndex;
        },
        async () => {
          setColumns((current) =>
            moveOrderToStatus(
              current,
              variables.orderId,
              queue.persistedStatus,
              queue.persistedIndex,
              !queue.lastMutationSucceeded,
            ),
          );
          pendingStatusMutationsRef.current.delete(variables.orderId);
          await statusWrite.refetch();
        },
      );
    },
    [statusWrite],
  );

  const enqueueDateMutation = React.useCallback(
    (variables: DateMutationVariables) => {
      const existingQueue = pendingDateMutationsRef.current.get(variables.orderId);
      if (existingQueue) {
        if (!existingQueue.persistedDates.has(variables.change.field)) {
          existingQueue.persistedDates.set(variables.change.field, variables.previous);
        }
        existingQueue.mutations.push(variables);
        return;
      }

      const queue: PendingDateMutations = {
        mutations: [variables],
        persistedDates: new Map([[variables.change.field, variables.previous]]),
      };
      pendingDateMutationsRef.current.set(variables.orderId, queue);

      void drainMutationQueue(
        queue.mutations,
        (pendingVariables) => dateWrite.run(pendingVariables),
        (persistedVariables, succeeded) => {
          if (!succeeded) return;

          queue.persistedDates.set(persistedVariables.change.field, persistedVariables.change);
        },
        async () => {
          setColumns((current) => {
            let next = current;
            for (const change of queue.persistedDates.values()) {
              next = updateOrderDateInColumns(next, variables.orderId, change);
            }
            return next;
          });
          pendingDateMutationsRef.current.delete(variables.orderId);
          await dateWrite.refetch();
        },
      );
    },
    [dateWrite],
  );

  const enqueuePaidMutation = React.useCallback(
    (variables: PaidMutationVariables, previous: PaymentFields) => {
      const existingQueue = pendingPaidMutationsRef.current.get(variables.orderId);
      if (existingQueue) {
        existingQueue.mutations.push(variables);
        return;
      }

      const queue: PendingPaidMutations = { mutations: [variables], persisted: previous };
      pendingPaidMutationsRef.current.set(variables.orderId, queue);

      void drainMutationQueue(
        queue.mutations,
        (pendingVariables) => paidWrite.run(pendingVariables),
        (persistedVariables, succeeded) => {
          if (!succeeded) return;

          queue.persisted = { paid: persistedVariables.paid };
        },
        async () => {
          setColumns((current) =>
            updateOrderInColumns(current, variables.orderId, (order) => ({
              ...order,
              ...queue.persisted,
            })),
          );
          pendingPaidMutationsRef.current.delete(variables.orderId);
          await paidWrite.refetch();
        },
      );
    },
    [paidWrite],
  );

  const handlePaidChange = React.useCallback(
    (orderId: string, paid: boolean) => {
      const order = Object.values(columns)
        .flat()
        .find((candidate) => candidate.orderId === orderId);
      if (!order) return;

      setColumns((current) =>
        updateOrderInColumns(current, orderId, (shown) => ({
          ...shown,
          paid,
        })),
      );

      enqueuePaidMutation({ orderId, paid }, { paid: order.paid });
    },
    [columns, enqueuePaidMutation],
  );

  const handleDateChange = React.useCallback(
    (orderId: string, change: OrderDateChange) => {
      const order = Object.values(columns)
        .flat()
        .find((candidate) => candidate.orderId === orderId);
      if (!order) return;

      setColumns((current) => updateOrderDateInColumns(current, orderId, change));

      enqueueDateMutation({ orderId, change, previous: dateOf(order, change.field) });
    },
    [columns, enqueueDateMutation],
  );

  const handleMove = React.useCallback(
    ({
      activeContainer,
      activeIndex,
      overContainer,
      overIndex,
      event,
    }: KanbanMoveEvent<OrderStatus>) => {
      if (activeContainer === overContainer) return;

      enqueueStatusMutation({
        orderId: String(event.active.id),
        status: overContainer,
        previousStatus: activeContainer,
        previousIndex: activeIndex,
        targetIndex: overIndex,
      });
    },
    [enqueueStatusMutation],
  );

  return (
    <Kanban
      value={columns}
      onValueChange={setColumns}
      onMove={handleMove}
      getItemValue={(item) => item.orderId}
      className="flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-hidden"
    >
      <HeldOrderTracker onHeldOrderChange={setHeldOrderId} />
      <KanbanBoard className="min-h-0 flex-1 grid-cols-1 gap-3 sm:min-w-[720px] sm:grid-cols-3">
        {ORDER_STATUSES.map((columnId) => {
          const fetchedCount = snapshot.columns[columnId].length;
          const { search, count } = ordersPages[columnId];
          return (
            <OrderColumn
              key={columnId}
              columnId={columnId}
              orders={columns[columnId]}
              cutCount={columnTotals[columnId] - fetchedCount}
              ordersPage={{ search, count: count + columns[columnId].length - fetchedCount }}
              isLoading={isLoading}
              currency={currency}
              dateFormat={dateFormat}
              onDateChange={handleDateChange}
              onPaidChange={handlePaidChange}
            />
          );
        })}
      </KanbanBoard>
      <KanbanOverlay className="rounded-md border-2 border-dashed bg-muted/10" />
    </Kanban>
  );
}

export default function OrderKanban({
  orders,
  columnTotals,
  ordersPages,
  ordersUpdatedAt,
  isLoading,
  currency,
  dateFormat,
}: OrdersKanbanProps) {
  const snapshot = React.useMemo((): OrdersSnapshot => {
    const grouped: OrderColumns = {
      Ordered: [],
      Shipped: [],
      Owned: [],
    };

    for (const order of orders) {
      grouped[order.status].push(order);
    }

    return { columns: grouped, fetchedAt: ordersUpdatedAt };
  }, [orders, ordersUpdatedAt]);

  return (
    <OrderKanbanBoard
      snapshot={snapshot}
      columnTotals={columnTotals}
      ordersPages={ordersPages}
      isLoading={isLoading}
      currency={currency}
      dateFormat={dateFormat}
    />
  );
}
