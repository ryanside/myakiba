import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import { SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { DateFormat, Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { CELL_TRIGGER_CLASS_NAME } from "@/components/cells/cell-trigger";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { PopoverDatePickerCell } from "@/components/cells/popover-date-picker-cell";
import { PopoverReleaseDateCell } from "@/components/cells/popover-release-date-cell";
import { SelectCell } from "@/components/cells/select-cell";
import { AlsoUpdateItems } from "@/components/orders/also-update-items";
import { OrderSteps } from "@/components/orders/order-steps";
import { OverdueBadge } from "@/components/orders/overdue-badge";
import { PaidToggle, PaymentBadge } from "@/components/orders/payment";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineShopCell } from "@/components/vocabulary-fields";
import type { Saving } from "@/data/client";
import { isNoPrice } from "@/lib/money-input";
import type { EditOrderField } from "@/lib/orders";
import { cn } from "@/lib/utils";

const FEES = [
  { field: "shippingFee", label: "Shipping" },
  { field: "taxes", label: "Taxes" },
  { field: "duties", label: "Duties" },
  { field: "tariffs", label: "Tariffs" },
  { field: "miscFees", label: "Other fees" },
] as const;

function Section({
  title,
  className,
  children,
}: {
  readonly title: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className={cn("flex min-w-0 flex-col gap-2", className)}>
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="flex min-h-8 items-center justify-between gap-4 text-sm [&_button]:font-normal">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Details({
  order,
  dateFormat,
  onEditField,
  alsoUpdateItems,
  onAlsoUpdateItemsChange,
}: {
  readonly order: Order | undefined;
  readonly dateFormat: DateFormat;
  readonly onEditField: EditOrderField;
  readonly alsoUpdateItems: boolean;
  readonly onAlsoUpdateItemsChange: (checked: boolean) => void;
}): ReactNode {
  return (
    <>
      <Row label="Shop">
        {order ? (
          <div className="min-w-0 flex-1 animate-data-in">
            <InlineShopCell
              value={order.shop}
              onSubmit={(shop) => onEditField("shop", shop)}
              placeholder="Add shop"
              previewClassName="text-sm"
              align="end"
            />
          </div>
        ) : (
          <Skeleton className="h-4 w-20" />
        )}
      </Row>
      <Row label="Shipping method">
        {order ? (
          <div className="min-w-0 flex-1 animate-data-in">
            <SelectCell
              label="Shipping method"
              value={order.shippingMethod}
              options={SHIPPING_METHODS}
              blank={{ value: "n/a", placeholder: "Add shipping method" }}
              align="end"
              onSubmit={(method) => onEditField("shippingMethod", method)}
            />
          </div>
        ) : (
          <Skeleton className="h-4 w-16" />
        )}
      </Row>
      <Row label="Release">
        {order ? (
          <div className="flex animate-data-in items-center gap-4">
            <OverdueBadge order={order} />
            <PopoverReleaseDateCell
              label="Release Date"
              value={order.releaseDate}
              dateFormat={dateFormat}
              orderId={order.orderId}
              onSubmit={(releaseDate) => onEditField("releaseDate", releaseDate)}
              placeholder="Add release date"
              triggerClassName="w-auto"
            />
          </div>
        ) : (
          <Skeleton className="h-4 w-20" />
        )}
      </Row>
      {order?.itemCount === 0 ? null : (
        <AlsoUpdateItems
          checked={alsoUpdateItems}
          onCheckedChange={onAlsoUpdateItemsChange}
          disabled={!order}
          className="min-h-8 *:data-[slot=label]:font-normal *:data-[slot=label]:text-muted-foreground"
        />
      )}
    </>
  );
}

const feesOf = (order: Order): number => FEES.reduce((sum, { field }) => sum + order[field], 0);

function FeesAndTotal({
  order,
  currency,
  locale,
  onEditField,
}: {
  readonly order: Order;
  readonly currency: Currency;
  readonly locale: string;
  readonly onEditField: EditOrderField;
}): ReactNode {
  const [showsZeroFees, setShowsZeroFees] = useState(false);
  const feeRows = useRef<HTMLDivElement>(null);
  const addFee = useRef<HTMLButtonElement>(null);
  const firstZeroFee = FEES.findIndex(({ field }) => isNoPrice(order[field]));

  const focusFirstZeroFee = () =>
    feeRows.current?.children[firstZeroFee]?.querySelector("button")?.focus();

  return (
    <div className="animate-data-in">
      <div
        ref={feeRows}
        onBlur={({ relatedTarget }) => {
          if (relatedTarget === null || relatedTarget !== addFee.current) return;
          // A cleared fee removes the button that was about to take the focus.
          queueMicrotask(() => {
            if (!relatedTarget.isConnected) focusFirstZeroFee();
          });
        }}
      >
        {FEES.filter(({ field }) => showsZeroFees || !isNoPrice(order[field])).map(
          ({ field, label }) => (
            <Row key={field} label={label}>
              <div className="w-32 tabular-nums">
                <InlineCurrencyCell
                  label={label}
                  value={order[field]}
                  currency={currency}
                  locale={locale}
                  onSubmit={(amount) => {
                    if (isNoPrice(amount)) setShowsZeroFees(true);
                    return onEditField(field, amount);
                  }}
                  zeroAsEmpty
                  placeholder="Add"
                  align="end"
                />
              </div>
            </Row>
          ),
        )}
      </div>
      {firstZeroFee === -1 || showsZeroFees ? null : (
        <Button
          ref={addFee}
          variant="ghost"
          onClick={() => {
            flushSync(() => setShowsZeroFees(true));
            focusFirstZeroFee();
          }}
          className={cn(CELL_TRIGGER_CLASS_NAME, "w-auto font-normal text-muted-foreground")}
        >
          Add fee
        </Button>
      )}
      <div className="mt-2 flex min-h-10 items-center justify-between gap-4 border-t pt-2">
        <span className="text-sm font-medium">Total</span>
        <span className="text-lg font-medium tracking-tight tabular-nums">
          {formatCurrencyFromMinorUnits(order.total, currency, locale)}
        </span>
      </div>
    </div>
  );
}

export function OrderSummary({
  order,
  currency,
  locale,
  dateFormat,
  onEditField,
  onSetPaid,
  alsoUpdateItems,
  onAlsoUpdateItemsChange,
}: {
  readonly order: Order | undefined;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onEditField: EditOrderField;
  readonly onSetPaid: (paid: boolean) => Saving;
  readonly alsoUpdateItems: boolean;
  readonly onAlsoUpdateItemsChange: (checked: boolean) => void;
}): ReactNode {
  const paidId = useId();

  return (
    <div className="@container" aria-busy={!order}>
      <div className="grid gap-x-12 gap-y-8 @2xl:grid-cols-2 @2xl:grid-rows-[auto_1fr] @4xl:grid-cols-3 @4xl:grid-rows-none">
        <Section title="Progress">
          <OrderSteps order={order} dateFormat={dateFormat} onEditField={onEditField} />
          <div className="mt-2.5 flex min-h-8 items-center justify-between gap-4">
            {order ? (
              <>
                <PaidToggle id={paidId} paid={order.paid} onPaidChange={onSetPaid}>
                  {order.paid ? <PaymentBadge paid size="lg" /> : "Paid"}
                </PaidToggle>
                <div className="flex animate-data-in items-center gap-4">
                  {order.paid ? null : <PaymentBadge paid={false} />}
                  <PopoverDatePickerCell
                    label="Payment Date"
                    value={order.paymentDate}
                    dateFormat={dateFormat}
                    onSubmit={(date) => onEditField("paymentDate", date)}
                    placeholder="Add date"
                    triggerClassName="w-auto font-normal"
                  />
                </div>
              </>
            ) : (
              <>
                <Skeleton className="h-4 w-14" />
                <Skeleton className="h-4 w-20" />
              </>
            )}
          </div>
        </Section>
        <Section title="Details">
          <Details
            order={order}
            dateFormat={dateFormat}
            onEditField={onEditField}
            alsoUpdateItems={alsoUpdateItems}
            onAlsoUpdateItemsChange={onAlsoUpdateItemsChange}
          />
        </Section>
        <Section
          title="Costs"
          className="@2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @4xl:col-start-3 @4xl:row-span-1"
        >
          <Row label="Items">
            {order ? (
              <span className="animate-data-in tabular-nums">
                {formatCurrencyFromMinorUnits(order.total - feesOf(order), currency, locale)}
              </span>
            ) : (
              <Skeleton className="h-4 w-20" />
            )}
          </Row>
          {order ? (
            <FeesAndTotal
              order={order}
              currency={currency}
              locale={locale}
              onEditField={onEditField}
            />
          ) : null}
        </Section>
      </div>
    </div>
  );
}
