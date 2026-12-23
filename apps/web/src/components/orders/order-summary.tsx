import { useId } from "react";
import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import type { DateFormat, Currency, OrderStatus } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { Skeleton } from "@/components/ui/skeleton";
import type { Saving } from "@/data/client";
import { usePendingValue } from "@/hooks/use-pending-value";
import type { EditOrderField } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { PaidToggle } from "./payment";
import {
  Timeline,
  TimelineItem,
  TimelineIndicator,
  TimelineSeparator,
  TimelineHeader,
  TimelineTitle,
  TimelineDate,
} from "@/components/reui/timeline";

const STATUS_TO_STEP = {
  Ordered: 1,
  Shipped: 2,
  Owned: 3,
} satisfies Record<OrderStatus, number>;

const FEES = [
  { field: "shippingFee", label: "Shipping" },
  { field: "taxes", label: "Taxes" },
  { field: "duties", label: "Duties" },
  { field: "tariffs", label: "Tariffs" },
  { field: "miscFees", label: "Other fees" },
] as const;

function CostRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="flex min-h-8 items-center justify-between gap-8 text-sm">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function OrderPaid({
  paid,
  onSetPaid,
}: {
  readonly paid: boolean;
  readonly onSetPaid: (paid: boolean) => Saving;
}): ReactNode {
  const id = useId();
  const [shown, submit] = usePendingValue(paid, onSetPaid);
  return <PaidToggle id={id} paid={shown} onPaidChange={submit} />;
}

export function OrderSummary({
  order,
  isLoading,
  currency,
  locale,
  dateFormat,
  onEditField,
  onSetPaid,
}: {
  readonly order: Order | undefined;
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onEditField: EditOrderField;
  readonly onSetPaid: (paid: boolean) => Saving;
}): ReactNode {
  const activeStep = order ? STATUS_TO_STEP[order.status] : 0;

  const totalAmount = order?.total ?? 0;
  const feesTotal = order ? FEES.reduce((sum, { field }) => sum + order[field], 0) : 0;

  const timelineSteps = [
    { step: 1, title: "Ordered", field: "orderDate", dateLabel: "Order Date" },
    { step: 2, title: "Shipped", field: "shippingDate", dateLabel: "Shipping Date" },
    { step: 3, title: "Owned", field: "collectionDate", dateLabel: "Collection Date" },
  ] as const;

  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[3fr_2fr]" aria-busy={isLoading}>
      <section className="flex flex-col gap-4">
        <h2 className="text-base font-medium text-foreground">Progress</h2>
        <Timeline orientation="horizontal" value={isLoading ? 0 : activeStep}>
          {timelineSteps.map(({ step, title, field, dateLabel }) => (
            <TimelineItem key={step} step={step}>
              <TimelineIndicator
                className={cn(
                  "group-data-completed/timeline-item:bg-primary",
                  !isLoading && step === activeStep && "ring-4 ring-primary/15",
                )}
              />
              <TimelineSeparator />
              <TimelineHeader>
                <TimelineTitle
                  className={cn(!isLoading && step > activeStep && "text-muted-foreground")}
                >
                  {title}
                </TimelineTitle>
              </TimelineHeader>
              <TimelineDate>
                {order ? (
                  <PopoverDatePickerCell
                    label={dateLabel}
                    value={order[field]}
                    dateFormat={dateFormat}
                    onSubmit={(date) => onEditField(field, date)}
                    placeholder={step <= activeStep ? "Add date" : "Pending"}
                    triggerClassName="h-6 w-auto animate-data-in text-xs text-muted-foreground"
                  />
                ) : (
                  <Skeleton className="my-1.5 h-3 w-12 max-w-full" />
                )}
              </TimelineDate>
            </TimelineItem>
          ))}
        </Timeline>
        {isLoading || !order ? (
          <Skeleton className="my-1.5 h-5 w-32" />
        ) : (
          <div className="animate-data-in flex items-center gap-4 text-sm">
            <span className="text-muted-foreground">Payment</span>
            <OrderPaid paid={order.paid} onSetPaid={onSetPaid} />
            <div>
              <PopoverDatePickerCell
                label="Payment Date"
                value={order.paymentDate}
                dateFormat={dateFormat}
                onSubmit={(date) => onEditField("paymentDate", date)}
                placeholder="Add date"
                triggerClassName="w-auto font-normal"
              />
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-medium text-foreground">Cost breakdown</h2>
        <div className="flex flex-col">
          <CostRow label="Items">
            {order ? (
              <span className="animate-data-in font-medium tabular-nums">
                {formatCurrencyFromMinorUnits(totalAmount - feesTotal, currency, locale)}
              </span>
            ) : (
              <Skeleton className="h-4 w-20" />
            )}
          </CostRow>
          {FEES.map(({ field, label }) => (
            <CostRow key={field} label={label}>
              {order ? (
                <div className="animate-data-in w-32 tabular-nums">
                  <InlineCurrencyCell
                    label={label}
                    value={order[field]}
                    currency={currency}
                    locale={locale}
                    onSubmit={(amount) => onEditField(field, amount)}
                    zeroAsEmpty
                    placeholder="Add"
                    align="end"
                  />
                </div>
              ) : (
                <Skeleton className="h-4 w-20" />
              )}
            </CostRow>
          ))}
        </div>
        <div className="flex min-h-7 items-center justify-between pt-2">
          <span className="text-sm font-medium">Total</span>
          {isLoading ? (
            <Skeleton className="h-6 w-24" />
          ) : (
            <span className="animate-data-in text-lg font-medium tracking-tight tabular-nums">
              {formatCurrencyFromMinorUnits(totalAmount, currency, locale)}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
